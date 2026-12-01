import json
from pathlib import Path
import sys
import threading
import unittest
from urllib.request import Request, urlopen
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'runtime'))
from e5_service import rank_suggestions, validate_request, E5Engine
from server import BilansServer


class RankingTests(unittest.TestCase):
    def setUp(self):
        self.queries = [{'text': 'laptop', 'entryType': 'wydatek', 'scope': ''}]
        self.examples = [
            {'text': 'komputer do biura', 'category': 'Komputerowe', 'scope': 'firmowe', 'entryType': 'wydatek'},
            {'text': 'komputer dla rodziny', 'category': 'Komputerowe', 'scope': 'domowe', 'entryType': 'wydatek'}]

    def test_conflicting_scopes_abstain_but_category_agrees(self):
        result = rank_suggestions(self.queries, self.examples, [[.94, .93]])[0]
        self.assertNotIn('scope', result)
        self.assertEqual(result['category']['value'], 'Komputerowe')

    def test_explicit_scope_excludes_conflicting_example(self):
        self.queries[0]['scope'] = 'domowe'
        result = rank_suggestions(self.queries, self.examples, [[.99, .90]])[0]
        self.assertEqual(result['scope']['value'], 'domowe')

    def test_low_score_abstains(self):
        self.assertEqual(rank_suggestions(self.queries, self.examples, [[.73, .72]]), [{}])

    def test_opposite_transaction_type_excluded(self):
        self.queries[0]['entryType'] = 'przychód'
        self.assertEqual(rank_suggestions(self.queries, self.examples, [[.99, .99]]), [{}])

    def test_limits_and_invalid_fields(self):
        for value in [None, {}, {'queries': self.queries * 31, 'examples': self.examples},
                      {'queries': [{'text': 'x' * 513}], 'examples': self.examples},
                      {'queries': self.queries, 'examples': self.examples * 101}]:
            with self.assertRaises(ValueError):
                validate_request(value)

    def test_missing_model_does_not_download(self):
        engine = E5Engine(ROOT / 'nonexistent-model')
        self.assertFalse(engine.available())
        with self.assertRaises(RuntimeError):
            engine.suggest({'queries': self.queries, 'examples': self.examples})


class FakeEngine:
    def available(self):
        return True

    def suggest(self, payload):
        validate_request(payload)
        return [{'category': {'value': 'Komputerowe', 'example': 'router', 'score': .9}}]


class HttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = BilansServer(0, ROOT, FakeEngine())
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.address = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request(self, path, headers=None, data=None):
        request = Request(self.address + path, headers=headers or {}, data=data)
        try:
            return urlopen(request, timeout=5)
        except HTTPError as error:
            return error

    def test_status_not_cached(self):
        with self.request('/api/e5/status') as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(response.headers['Cache-Control'], 'no-store')
            self.assertTrue(json.load(response)['token'])

    def test_local_page_served_runtime_not_exposed(self):
        for path, code in [('/', 200), ('/src/e5.js', 200), ('/runtime/server.py', 404), ('/../README.md', 403)]:
            with self.request(path) as response:
                self.assertEqual(response.status, code)

    def test_browser_e5_modules_served_with_js_mime(self):
        # Moduł Web Workera i runtime muszą mieć typ JavaScript niezależnie od rejestru Windows.
        for path in ['/src/e5-worker.js', '/src/e5-core.js', '/src/vendor/onnxruntime-web-1.31.1/ort.webgpu.min.mjs',
                     '/src/vendor/onnxruntime-web-1.31.1/ort-wasm-simd-threaded.asyncify.mjs', '/src/vendor/tokenizers-0.2.0/tokenizers.min.mjs']:
            with self.request(path) as response:
                self.assertEqual(response.status, 200, path)
                self.assertTrue(response.headers['Content-Type'].startswith('text/javascript'), path)

    def test_cross_origin_and_host_rejected(self):
        for headers in [{'Origin': 'https://other.example'}, {'Host': 'other.example'}, {'Sec-Fetch-Site': 'cross-site'}]:
            with self.request('/api/e5/status', headers) as response:
                self.assertEqual(response.status, 403)

    def test_post_requires_token(self):
        with self.request('/api/e5/suggest', {'Content-Type': 'application/json'}, b'{}') as response:
            self.assertEqual(response.status, 403)

    def test_authorized_post_and_input_validation(self):
        headers = {'Content-Type': 'application/json', 'X-Bilans-Token': self.server.token, 'Origin': self.address}
        payload = {'queries': [{'text': 'nowy router'}], 'examples': [{'text': 'router', 'category': 'Komputerowe'}]}
        with self.request('/api/e5/suggest', headers, json.dumps(payload).encode()) as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(json.load(response)['suggestions'][0]['category']['value'], 'Komputerowe')
        with self.request('/api/e5/suggest', headers, b'{}') as response:
            self.assertEqual(response.status, 400)


if __name__ == '__main__':
    unittest.main()
