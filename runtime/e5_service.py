"""Local, read-only multilingual E5 inference. No downloads or training."""
from collections import OrderedDict
from pathlib import Path
import os
import threading
import time

MAX_EXAMPLES = 200
MAX_QUERIES = 30
MIN_SCORE = 0.82  # Retrieval heuristic, NOT a calibrated probability.
MIN_MARGIN = 0.03


def model_directory():
    root = Path(os.environ.get("SRODOWISKA_ROOT", r"D:\Users\Admin\Środowiska")).resolve()
    return Path(os.environ.get("BILANS_E5_MODEL", str(root / "Modele" / "multilingual-e5-base-d1287505"))).resolve()


def validate_request(payload):
    if not isinstance(payload, dict):
        raise ValueError("Niepoprawne zapytanie.")
    queries, examples = payload.get("queries"), payload.get("examples")
    if not isinstance(queries, list) or not 1 <= len(queries) <= MAX_QUERIES:
        raise ValueError("Dozwolone 1–30 pozycji.")
    if not isinstance(examples, list) or not 1 <= len(examples) <= MAX_EXAMPLES:
        raise ValueError("Dozwolone 1–200 przykładów.")
    for item in queries + examples:
        if not isinstance(item, dict) or not isinstance(item.get("text"), str) or not 1 <= len(item["text"].strip()) <= 512:
            raise ValueError("Opis musi mieć 1–512 znaków.")
        if item.get("entryType", "") not in ("", "wydatek", "przychód"):
            raise ValueError("Niepoprawny typ wpisu.")
        if item.get("scope", "") not in ("", "firmowe", "domowe", "nieokreślone"):
            raise ValueError("Niepoprawny rodzaj wpisu.")
    for item in examples:
        if not isinstance(item.get("category"), str) or not 1 <= len(item["category"]) <= 120:
            raise ValueError("Niepoprawna kategoria.")
    return queries, examples


def rank_suggestions(queries, examples, scores):
    results = []
    for query, row in zip(queries, scores):
        candidates = sorted(
            [(float(score), example) for score, example in zip(row, examples)
             if not (query.get("entryType") and example.get("entryType") and query["entryType"] != example["entryType"])
             and not (query.get("scope") in ("firmowe", "domowe") and example.get("scope") in ("firmowe", "domowe") and query["scope"] != example["scope"])],
            key=lambda item: item[0], reverse=True)
        suggestion = {}
        for field in ("category", "scope"):
            valid = [(score, example) for score, example in candidates
                     if example.get(field) not in (None, "", "Inne", "nieokreślone")]
            if not valid:
                continue
            score, best = valid[0]
            competing = max((s for s, e in candidates if e.get(field) != best[field]), default=-1.0)
            if score >= MIN_SCORE and score - competing >= MIN_MARGIN:
                suggestion[field] = {"value": best[field], "example": best["text"], "score": round(score, 4)}
        results.append(suggestion)
    return results


class E5Engine:
    def __init__(self, directory=None):
        self.directory = Path(directory) if directory else model_directory()
        self.lock = threading.Lock()
        self.session = None
        self.cache = OrderedDict()

    def available(self):
        return all((self.directory / "onnx" / name).is_file() for name in ("model.onnx", "tokenizer.json"))

    def _load(self):
        if self.session is not None:
            return
        if not self.available():
            raise RuntimeError("Brak lokalnego modelu E5. Parser pozostaje dostępny.")
        import numpy as np
        import onnxruntime as ort
        from tokenizers import Tokenizer
        self.np = np
        tokenizer = Tokenizer.from_file(str(self.directory / "onnx" / "tokenizer.json"))
        tokenizer.enable_truncation(max_length=256)
        tokenizer.enable_padding(pad_id=1, pad_token="<pad>")
        options = ort.SessionOptions()
        options.intra_op_num_threads = min(4, os.cpu_count() or 1)
        options.inter_op_num_threads = 1
        session = ort.InferenceSession(str(self.directory / "onnx" / "model.onnx"), sess_options=options, providers=["CPUExecutionProvider"])
        self.tokenizer, self.session = tokenizer, session

    def _encode(self, texts, deadline):
        # E5 symmetric similarity uses query: on both sides, including Polish.
        missing = list(dict.fromkeys(text for text in texts if text not in self.cache))
        for start in range(0, len(missing), 8):
            if time.monotonic() > deadline:
                raise TimeoutError("Pierwsze indeksowanie trwa dłużej. Spróbuj ponownie; obliczone wektory pozostają w pamięci.")
            batch = missing[start:start + 8]
            tokens = self.tokenizer.encode_batch(["query: " + text for text in batch])
            ids = self.np.array([token.ids for token in tokens], dtype=self.np.int64)
            mask = self.np.array([token.attention_mask for token in tokens], dtype=self.np.int64)
            hidden = self.session.run(["last_hidden_state"], {"input_ids": ids, "attention_mask": mask})[0]
            pooled = (hidden * mask[..., None]).sum(axis=1) / mask.sum(axis=1, keepdims=True)
            pooled /= self.np.maximum(self.np.linalg.norm(pooled, axis=1, keepdims=True), 1e-12)
            for text, vector in zip(batch, pooled):
                self.cache[text] = vector.astype(self.np.float32)
        vectors = self.np.stack([self.cache[text] for text in texts])
        for text in texts:
            self.cache.move_to_end(text)
        while len(self.cache) > 4096:
            self.cache.popitem(last=False)
        return vectors

    def suggest(self, payload):
        queries, examples = validate_request(payload)
        if not self.lock.acquire(blocking=False):
            raise BlockingIOError("E5 kończy poprzednie zapytanie. Spróbuj ponownie za chwilę.")
        try:
            deadline = time.monotonic() + 50
            self._load()
            vectors = self._encode([q["text"] for q in queries] + [e["text"] for e in examples], deadline)
            scores = vectors[:len(queries)] @ vectors[len(queries):].T
            return rank_suggestions(queries, examples, scores)
        finally:
            self.lock.release()
