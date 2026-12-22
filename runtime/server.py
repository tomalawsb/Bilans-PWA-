"""Bilans static PWA + loopback-only embedding API (EmbeddingGemma 2). stdlib HTTP, no CORS."""
import argparse
import base64
import importlib.util
import json
import logging
from pathlib import Path
import secrets
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, unquote
import webbrowser

from embed_service import EmbedEngine, MODEL_ID, DIMENSIONS, MAX_TEXTS


class BilansServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, port, project, engine=None):
        self.project = Path(project).resolve()
        self.engine = engine or EmbedEngine()
        self.token = secrets.token_urlsafe(32)
        super().__init__(("127.0.0.1", port), Handler)


class Handler(SimpleHTTPRequestHandler):
    # Explicit types: Windows registry may map .mjs/.wasm to wrong MIME types (module workers need JS MIME).
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(args[2].project), **kwargs)

    def log_message(self, fmt, *args):
        # Do not log request bodies, financial descriptions, or auth tokens.
        logging.info("HTTP %s", args[1] if len(args) > 1 else "request")

    def _trusted(self, mutation=False):
        port = self.server.server_port
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        if host not in hosts or self.headers.get("Sec-Fetch-Site") == "cross-site":
            return False
        if origin is not None and origin != f"http://{host}":
            return False
        if mutation and not secrets.compare_digest(self.headers.get("X-Bilans-Token", ""), self.server.token):
            return False
        return True

    def _json(self, status, value):
        data = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def do_GET(self):
        if not self._trusted():
            return self._json(403, {"error": "Niedozwolony host lub origin."})
        if urlsplit(self.path).path == "/api/embed/status":
            dependencies = all(importlib.util.find_spec(m) is not None for m in ("numpy", "onnxruntime", "tokenizers"))
            return self._json(200, {"available": self.server.engine.available() and dependencies,
                                    "token": self.server.token, "model": MODEL_ID, "dims": DIMENSIONS, "maxTexts": MAX_TEXTS})
        if urlsplit(self.path).path.startswith("/api/"):
            return self._json(404, {"error": "Nieznane API."})
        super().do_GET()

    def do_HEAD(self):
        if not self._trusted():
            self.send_error(403)
            return
        super().do_HEAD()

    def send_head(self):
        # Serve only PWA assets; never expose runtime, reports, tools or output folders.
        relative = unquote(urlsplit(self.path).path).lstrip("/") or "index.html"
        path = (self.server.project / relative).resolve()
        allowed_files = {"index.html", "service-worker.js", "manifest.webmanifest", "manifest-voice.webmanifest"}
        allowed_dirs = {"src", "icons", "voice"}
        if not path.is_relative_to(self.server.project):
            self.send_error(403)
            return None
        parts = path.relative_to(self.server.project).parts
        if not parts or (relative not in allowed_files and parts[0] not in allowed_dirs):
            self.send_error(404)
            return None
        if path.is_dir() and not (path / "index.html").is_file():
            self.send_error(404)
            return None
        return super().send_head()

    def do_POST(self):
        if not self._trusted(mutation=True):
            return self._json(403, {"error": "Niedozwolone żądanie."})
        if urlsplit(self.path).path != "/api/embed/vectors":
            return self._json(404, {"error": "Nieznane API."})
        if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            return self._json(415, {"error": "Wymagany JSON."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size < 1 or size > 600_000:
                return self._json(413, {"error": "Niepoprawny rozmiar danych."})
            self.connection.settimeout(10)
            payload = json.loads(self.rfile.read(size))
            vectors = self.server.engine.embed(payload)
            return self._json(200, {"model": MODEL_ID, "dims": DIMENSIONS,
                                    "vectors": [base64.b64encode(vector).decode("ascii") for vector in vectors]})
        except (ValueError, TypeError, UnicodeDecodeError):
            return self._json(400, {"error": "Niepoprawne dane wejściowe."})
        except BlockingIOError as error:
            return self._json(429, {"error": str(error)})
        except (RuntimeError, TimeoutError) as error:
            return self._json(503, {"error": str(error)})
        except Exception:
            logging.exception("embedding model unavailable")
            return self._json(503, {"error": "Model znaczeniowy jest niedostępny. Działa parser; sprawdź log serwera."})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--log", type=Path)
    args = parser.parse_args()
    logging.basicConfig(filename=args.log, level=logging.INFO, encoding="utf-8", format="%(asctime)s %(levelname)s %(message)s")
    server = BilansServer(args.port, args.project)
    address = f"http://127.0.0.1:{server.server_port}/"
    print(f"Bilans: {address}\nZamknij okno, aby zatrzymać program.", flush=True)
    if args.open:
        webbrowser.open(address)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
