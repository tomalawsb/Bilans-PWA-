import base64
import json
from pathlib import Path
import struct
import sys
import tempfile
import threading
import unittest
from urllib.request import Request, urlopen
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'runtime'))
from embed_service import validate_texts, EmbedEngine, FILES, MODEL_ID, PROMPT, download  # noqa: E402
from server import BilansServer  # noqa: E402


class ValidationTests(unittest.TestCase):
    def test_limits_and_invalid_fields(self):
        for value in [None, {}, {'texts': []}, {'texts': ['a'] * 65}, {'texts': ['x' * 513]}, {'texts': ['  ']}, {'texts': [1]}]:
            with self.assertRaises(ValueError):
                validate_texts(value)
        self.assertEqual(validate_texts({'texts': ['pizza', 'kebab']}), ['pizza', 'kebab'])

    def test_missing_model_does_not_download(self):
        engine = EmbedEngine(ROOT / 'nonexistent-model')
        self.assertFalse(engine.available())
        with self.assertRaises(RuntimeError):
            engine.embed({'texts': ['pizza']})

    def test_pins_match_browser_manifest(self):
        core = (ROOT / 'src' / 'embed-core.js').read_text(encoding='utf-8')
        for relative, size, digest in FILES:
            self.assertIn(digest, core, relative)
            self.assertIn(str(size), core, relative)
        self.assertIn(PROMPT, core)
        self.assertIn(MODEL_ID.split('-fp32-')[0], (ROOT / 'src' / 'embed.js').read_text(encoding='utf-8'))

    def test_download_rejects_bad_checksum_and_keeps_nothing(self):
        class Response:
            status = 200
            def __init__(self, data): self.data = data
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self, n):
                chunk, self.data = self.data[:n], self.data[n:]
                return chunk
        sizes = {relative: size for relative, size, _ in FILES}
        def opener(request, timeout):
            relative = request.full_url.split('/resolve/')[1].split('/', 1)[1]
            return Response(b'\0' * min(sizes[relative], 1000))
        with tempfile.TemporaryDirectory() as folder:
            self.assertFalse(download(folder, log=lambda *_: None, opener=opener))
            self.assertFalse(any(Path(folder).rglob('*.onnx*')))
            self.assertFalse(EmbedEngine(folder).available())


class FakeEngine:
    def available(self):
        return True

    def embed(self, payload):
        texts = validate_texts(payload)
        return [struct.pack('<768f', *([1.0] + [0.0] * 767)) for _ in texts]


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
        try:
            return urlopen(Request(self.address + path, headers=headers or {}, data=data), timeout=5)
        except HTTPError as error:
            return error

    def test_status_and_vectors(self):
        status = json.load(self.request('/api/embed/status'))
        self.assertTrue(status['available'] in (True, False))
        self.assertEqual(status['model'], MODEL_ID)
        body = json.dumps({'texts': ['pizza', 'kebab']}).encode()
        headers = {'Content-Type': 'application/json', 'X-Bilans-Token': self.server.token}
        payload = json.load(self.request('/api/embed/vectors', headers, body))
        self.assertEqual(len(payload['vectors']), 2)
        vector = struct.unpack('<768f', base64.b64decode(payload['vectors'][0]))
        self.assertEqual(vector[0], 1.0)

    def test_requires_token_and_json(self):
        body = json.dumps({'texts': ['pizza']}).encode()
        self.assertEqual(self.request('/api/embed/vectors', {'Content-Type': 'application/json'}, body).status, 403)
        headers = {'Content-Type': 'text/plain', 'X-Bilans-Token': self.server.token}
        self.assertEqual(self.request('/api/embed/vectors', headers, body).status, 415)
        headers['Content-Type'] = 'application/json'
        self.assertEqual(self.request('/api/embed/vectors', headers, b'{"texts": []}').status, 400)

    def test_old_api_is_gone(self):
        self.assertEqual(self.request('/api/e5/status').status, 404)

    def test_runtime_folder_not_served(self):
        self.assertEqual(self.request('/runtime/embed_service.py').status, 404)


if __name__ == '__main__':
    unittest.main()
