// Opcjonalny test zgodności (prawdziwy model, poza projektem): ścieżka przeglądarkowa (onnxruntime-web WASM + tokenizers.js
// + src/e5-core.js, jak w src/e5-worker.js) daje te same wektory i rankingi co usługa komputera (runtime/e5_service.py).
//   BILANS_E5_MODEL=<folder z onnx/> BILANS_E5_WASM=<ort-wasm-simd-threaded.asyncify.wasm> BILANS_PYTHON=<python z venv Bilansu> node tests/e5-browser-parity.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { BILANS_E5_MODEL: modelDir, BILANS_E5_WASM: wasm, BILANS_PYTHON: python } = process.env;
if (!modelDir || !wasm || !python) throw new Error('Ustaw BILANS_E5_MODEL, BILANS_E5_WASM i BILANS_PYTHON.');
const ort = await import(path.join(root, 'src/vendor/onnxruntime-web-1.31.1/ort.webgpu.min.mjs'));
const { Tokenizer } = await import(path.join(root, 'src/vendor/tokenizers-0.2.0/tokenizers.min.mjs'));
await import(path.join(root, 'src/e5-core.js'));
const core = globalThis.BilansE5Core;
const onnx = path.join(modelDir, 'onnx');
ort.env.wasm.wasmBinary = fs.readFileSync(wasm);
ort.env.wasm.numThreads = 1;
const tokenizer = new Tokenizer(JSON.parse(fs.readFileSync(path.join(onnx, 'tokenizer.json'), 'utf8')), JSON.parse(fs.readFileSync(path.join(onnx, 'tokenizer_config.json'), 'utf8')));
const session = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(path.join(onnx, 'model.onnx'))), { executionProviders: ['wasm'] });
const texts = ['nowy przewód do podłączenia kamer u klienta', 'kabel do instalacji monitoringu u klienta', 'zakupy jedzenia dla rodziny', 'Żółć ĄĘ smartfon Samsung ½', 'x '.repeat(300)];
const batch = core.buildBatch(tokenizer, texts);
const output = await session.run({ input_ids: new ort.Tensor('int64', batch.ids, [batch.batch, batch.sequence]), attention_mask: new ort.Tensor('int64', batch.mask, [batch.batch, batch.sequence]) });
const vectors = core.meanPool(output.last_hidden_state.data, batch.batch, batch.sequence, 768, batch.mask);
const reference = JSON.parse(execFileSync(python, ['-B', '-c', `
import json, sys, time
sys.path.insert(0, ${JSON.stringify(path.join(root, 'runtime'))})
from e5_service import E5Engine
engine = E5Engine(${JSON.stringify(modelDir)}); engine._load()
print(json.dumps(engine._encode(json.loads(sys.argv[1]), time.monotonic() + 300).tolist()))`, JSON.stringify(texts)], { maxBuffer: 64 << 20 }));
let worst = 0;
vectors.forEach((vector, i) => vector.forEach((value, d) => { worst = Math.max(worst, Math.abs(value - reference[i][d])); }));
assert(worst < 1e-4, `max difference ${worst}`);
console.log(`OK: wektory przeglądarki = usługa komputera (maks. różnica ${worst.toExponential(2)}), w tym obcięcie do 256 tokenów`);
