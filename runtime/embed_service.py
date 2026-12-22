"""Lokalny model znaczeniowy EmbeddingGemma 2 (FP32, ONNX Runtime) dla URUCHOM.cmd.

Zwraca tylko wektory; ranking podpowiedzi, wyszukiwanie i duplikaty liczy przeglądarka z tych samych
wektorów, więc komputer i telefon dają identyczne wyniki. Bez sieci w trakcie pracy; model pobiera
tylko jawne polecenie: python -B runtime/embed_service.py --download (sumy SHA-256 przypięte poniżej).
"""
from collections import OrderedDict
from pathlib import Path
import argparse
import hashlib
import os
import sys
import threading
import time
import urllib.request

REVISION = "daa72c51243991dfcaf9f9137d2c573d8f7790c0"
MODEL_ID = "embeddinggemma-2-fp32-daa72c51"
PROMPT = "task: sentence similarity | query: "
DIMENSIONS = 768
MAX_TEXTS = 64
MAX_TOKENS = 256
BASE = "https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/" + REVISION + "/"
# (ścieżka w katalogu modelu, rozmiar w bajtach, SHA-256) – te same pliki i sumy co w src/embed-core.js (wariant fp32).
FILES = (
    ("onnx/model.onnx", 421421, "bc47de15f81208a5c99e5ab10f746d5e33b51ea228b7dc0bef9c133a94f1c1c3"),
    ("onnx/model.onnx_data", 1084170240, "9fd452bfc6916e5a92f080f8dada35598ca4512b21c65897d4c5974d5f9630a2"),
    ("tokenizer.json", 32170510, "4d777ef5bdc1aa36227abdfb77c3e49e7b9c892d16e1b6bda41c393504828be4"),
)


def model_directory():
    root = Path(os.environ.get("SRODOWISKA_ROOT", r"D:\Users\Admin\Środowiska")).resolve()
    return Path(os.environ.get("BILANS_EMBED_MODEL", str(root / "Modele" / "embeddinggemma-2-onnx-daa72c51"))).resolve()


def validate_texts(payload):
    if not isinstance(payload, dict):
        raise ValueError("Niepoprawne zapytanie.")
    texts = payload.get("texts")
    if not isinstance(texts, list) or not 1 <= len(texts) <= MAX_TEXTS:
        raise ValueError("Dozwolone 1–64 teksty w jednym zapytaniu.")
    for text in texts:
        if not isinstance(text, str) or not 1 <= len(text.strip()) or len(text) > 512:
            raise ValueError("Tekst musi mieć 1–512 znaków.")
    return texts


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(8 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def download(directory=None, log=print, opener=urllib.request.urlopen):
    """Pobiera brakujące pliki (ze wznawianiem przez .part) i sprawdza SHA-256. Zwraca True, gdy wszystko zgodne."""
    directory = Path(directory) if directory else model_directory()
    ok = True
    for relative, size, digest in FILES:
        target = directory / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.is_file() and target.stat().st_size == size and sha256_file(target) == digest:
            log(f"OK   {relative}")
            continue
        part = target.with_name(target.name + ".part")
        have = part.stat().st_size if part.is_file() else 0
        if have > size:
            part.unlink()
            have = 0
        if have < size:
            request = urllib.request.Request(BASE + relative, headers={"Range": f"bytes={have}-"} if have else {})
            with opener(request, timeout=60) as response:
                if have and getattr(response, "status", 206) != 206:
                    have = 0
                with open(part, "ab" if have else "wb") as handle:
                    done, last = have, 0.0
                    for block in iter(lambda: response.read(4 << 20), b""):
                        handle.write(block)
                        done += len(block)
                        if time.monotonic() - last > 2:
                            log(f"     {relative}: {done / 1e6:.0f} z {size / 1e6:.0f} MB")
                            last = time.monotonic()
        if part.stat().st_size != size or sha256_file(part) != digest:
            part.unlink(missing_ok=True)
            log(f"BŁĄD {relative}: suma SHA-256 niezgodna, plik usunięto – uruchom ponownie.")
            ok = False
            continue
        os.replace(part, target)
        log(f"OK   {relative} (pobrano i sprawdzono)")
    return ok


class EmbedEngine:
    def __init__(self, directory=None):
        self.directory = Path(directory) if directory else model_directory()
        self.lock = threading.Lock()
        self.session = None
        self.cache = OrderedDict()

    def available(self):
        return all((self.directory / relative).is_file() for relative, _size, _digest in FILES)

    def _load(self):
        if self.session is not None:
            return
        if not self.available():
            raise RuntimeError("Brak lokalnego modelu EmbeddingGemma 2. Pobierz go przez tools/manage.ps1 (opcja modelu). Parser pozostaje dostępny.")
        import numpy as np
        import onnxruntime as ort
        from tokenizers import Tokenizer
        self.np = np
        tokenizer = Tokenizer.from_file(str(self.directory / "tokenizer.json"))
        # Jak src/embed-core.js buildBatch: <bos> … <eos>, maks. 256 tokenów, dopełnienie <pad> (id 0) z prawej.
        tokenizer.enable_truncation(max_length=MAX_TOKENS)
        tokenizer.enable_padding(pad_id=0, pad_token="<pad>")
        options = ort.SessionOptions()
        options.intra_op_num_threads = min(4, os.cpu_count() or 1)
        options.inter_op_num_threads = 1
        session = ort.InferenceSession(str(self.directory / "onnx" / "model.onnx"), sess_options=options, providers=["CPUExecutionProvider"])
        self.tokenizer, self.session = tokenizer, session

    def _encode(self, texts, deadline):
        np = self.np
        missing = list(dict.fromkeys(text for text in texts if text not in self.cache))
        empty = np.zeros((0, 512), dtype=np.float32)
        for start in range(0, len(missing), 8):
            if time.monotonic() > deadline:
                raise TimeoutError("Obliczanie trwa dłużej niż zwykle. Spróbuj ponownie; policzone wektory zostają w pamięci.")
            batch = missing[start:start + 8]
            tokens = self.tokenizer.encode_batch([PROMPT + text for text in batch])
            ids = np.array([token.ids for token in tokens], dtype=np.int64)
            mask = np.array([token.attention_mask for token in tokens], dtype=np.int64)
            vectors = self.session.run(["sentence_embedding"], {"input_ids": ids, "attention_mask": mask,
                                                               "image_features": empty, "video_features": empty, "audio_features": empty})[0]
            vectors = vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-12)
            for text, vector in zip(batch, vectors):
                self.cache[text] = vector.astype(np.float32)
        result = np.stack([self.cache[text] for text in texts])
        for text in texts:
            self.cache.move_to_end(text)
        while len(self.cache) > 8192:
            self.cache.popitem(last=False)
        return result

    def embed(self, payload):
        """Zwraca listę wektorów float32 (bajty little-endian) dla payload["texts"]."""
        texts = [text.strip() for text in validate_texts(payload)]
        if not self.lock.acquire(timeout=30):
            raise BlockingIOError("Model kończy poprzednie obliczenia. Spróbuj ponownie za chwilę.")
        try:
            self._load()
            vectors = self._encode(texts, time.monotonic() + 50)
            return [vector.astype("<f4").tobytes() for vector in vectors]
        finally:
            self.lock.release()


def main():
    parser = argparse.ArgumentParser(description="Model znaczeniowy EmbeddingGemma 2 dla programu Bilans")
    parser.add_argument("--download", action="store_true", help="pobierz brakujące pliki modelu i sprawdź SHA-256")
    parser.add_argument("--check", action="store_true", help="tylko sprawdź, czy pliki modelu są kompletne")
    parser.add_argument("--dir", type=Path, default=None)
    args = parser.parse_args()
    directory = args.dir or model_directory()
    if args.download:
        print(f"Katalog modelu: {directory}")
        return 0 if download(directory) else 1
    engine = EmbedEngine(directory)
    print("kompletny" if engine.available() else "brak")
    return 0 if engine.available() else 1


if __name__ == "__main__":
    sys.exit(main())
