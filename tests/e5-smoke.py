"""Opt-in real model test: python -B tests/e5-smoke.py (no customer data)."""
from pathlib import Path
import sys
import json
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'runtime'))
from e5_service import E5Engine

engine = E5Engine()
payload = {
    'queries': [
        {'text': 'nowy przewód do podłączenia kamer u klienta', 'entryType': 'wydatek'},
        {'text': 'artykuły spożywcze dla rodziny', 'entryType': 'wydatek'},
        {'text': 'komputer', 'entryType': 'wydatek'}],
    'examples': [
        {'text': 'kabel do instalacji monitoringu u klienta', 'category': 'Monitoring', 'scope': 'firmowe', 'entryType': 'wydatek'},
        {'text': 'zakupy jedzenia dla rodziny', 'category': 'Jedzenie', 'scope': 'domowe', 'entryType': 'wydatek'},
        {'text': 'komputer', 'category': 'Komputerowe', 'scope': 'domowe', 'entryType': 'wydatek'},
        {'text': 'komputer', 'category': 'Komputerowe', 'scope': 'firmowe', 'entryType': 'wydatek'}]
}
start = time.perf_counter()
result = engine.suggest(payload)
cold = time.perf_counter() - start
start = time.perf_counter()
again = engine.suggest(payload)
warm = time.perf_counter() - start
assert result == again
assert 'scope' not in result[2], 'Ambiguous computer purchase must not infer business/private'
assert engine.session.get_providers() == ['CPUExecutionProvider']
assert list(engine.cache.values())[0].shape == (768,)
assert all(abs(float(engine.np.linalg.norm(vector)) - 1) < 1e-5 for vector in engine.cache.values())
print(json.dumps({'cold_seconds': round(cold, 3), 'warm_seconds': round(warm, 3), 'suggestions': result}, ensure_ascii=False, indent=2))
