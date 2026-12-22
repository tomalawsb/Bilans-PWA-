// Pamięć wektorów modelu znaczeniowego w IndexedDB (osobna baza, nie wpływa na dane programu).
// Klucz: identyfikator modelu + tekst, więc po zmianie modelu (np. FP32 → FP16) stare wektory są usuwane
// i liczone od nowa w tle. Wektory nie trafiają do kopii zapasowych ani Dropboxa.
export const VECTOR_DB = 'bilans-vectors-v1';
const STORE = 'vectors';
const META = 'meta';

function promisify(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function createVectorStore({ indexedDB = globalThis.indexedDB, dbName = VECTOR_DB, embed, batchSize = 16, maxMemory = 20000 } = {}) {
  let dbPromise = null;
  let modelId = '';
  const memory = new Map();

  function open() {
    if (!indexedDB) return Promise.resolve(null);
    if (!dbPromise) {
      dbPromise = new Promise(resolve => {
        const request = indexedDB.open(dbName, 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore(STORE);
          request.result.createObjectStore(META);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);   // bez IndexedDB działamy tylko w pamięci
        request.onblocked = () => resolve(null);
      }).then(async db => {
        if (db) modelId = (await promisify(db.transaction(META).objectStore(META).get('modelId')).catch(() => '')) || '';
        return db;
      });
    }
    return dbPromise;
  }

  async function readMany(keys) {
    const db = await open();
    const found = new Map();
    if (!db || !keys.length) return found;
    const store = db.transaction(STORE).objectStore(STORE);
    await Promise.all(keys.map(async key => {
      const value = await promisify(store.get(key)).catch(() => null);
      if (value) found.set(key, value instanceof Float32Array ? value : new Float32Array(value));
    }));
    return found;
  }

  async function writeMany(entries) {
    const db = await open();
    if (!db || !entries.length) return;
    await new Promise(resolve => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      for (const [key, vector] of entries) store.put(vector, key);
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    });
  }

  async function switchModel(nextId) {
    if (nextId === modelId) return;
    memory.clear();
    modelId = nextId;
    const db = await open();
    if (!db) return;
    await new Promise(resolve => {
      const tx = db.transaction([STORE, META], 'readwrite');
      tx.objectStore(STORE).clear();
      tx.objectStore(META).put(nextId, 'modelId');
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    });
  }

  function remember(key, vector) {
    memory.set(key, vector);
    if (memory.size > maxMemory) memory.delete(memory.keys().next().value);
  }

  // Wektory dla tekstów: najpierw pamięć i IndexedDB, brakujące liczy model (embed) partiami.
  // Zwraca Map tekst → Float32Array. onProgress(done, total) po każdej partii; signal przerywa obliczenia.
  async function get(texts, { autoLoad = false, onProgress, signal } = {}) {
    await open();
    const unique = [...new Set(texts.map(text => String(text || '').trim()).filter(Boolean))];
    const result = new Map();
    const keyOf = text => modelId + '|' + text;
    let missing = [];
    for (const text of unique) {
      const hit = modelId && memory.get(keyOf(text));
      if (hit) result.set(text, hit); else missing.push(text);
    }
    if (modelId && missing.length) {
      const stored = await readMany(missing.map(keyOf));
      missing = missing.filter(text => {
        const vector = stored.get(keyOf(text));
        if (!vector) return true;
        remember(keyOf(text), vector);
        result.set(text, vector);
        return false;
      });
    }
    let done = unique.length - missing.length;
    for (let start = 0; start < missing.length; start += batchSize) {
      if (signal?.aborted) throw Object.assign(new Error('Przerwano.'), { name: 'AbortError' });
      const part = missing.slice(start, start + batchSize);
      const answer = await embed(part, { autoLoad, signal });
      if (answer.modelId !== modelId) {
        const hadOld = Boolean(modelId);
        await switchModel(answer.modelId);
        if (hadOld && result.size) {
          // Wektory starego modelu nie są porównywalne – liczymy wszystko od nowa.
          return get(texts, { autoLoad, onProgress, signal });
        }
      }
      const writes = part.map((text, index) => [keyOf(text), answer.vectors[index]]);
      for (const [key, vector] of writes) remember(key, vector);
      part.forEach((text, index) => result.set(text, answer.vectors[index]));
      await writeMany(writes);
      done += part.length;
      onProgress?.(done, unique.length);
    }
    return result;
  }

  // Ile tekstów ma już wektor (bez liczenia).
  async function countCached(texts) {
    await open();
    if (!modelId) return 0;
    const unique = [...new Set(texts.map(text => String(text || '').trim()).filter(Boolean))];
    const stored = await readMany(unique.filter(text => !memory.has(modelId + '|' + text)).map(text => modelId + '|' + text));
    return unique.filter(text => memory.has(modelId + '|' + text)).length + stored.size;
  }

  async function clear() {
    memory.clear();
    const db = await open();
    if (!db) return;
    await new Promise(resolve => {
      const tx = db.transaction([STORE, META], 'readwrite');
      tx.objectStore(STORE).clear();
      tx.objectStore(META).clear();
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    });
    modelId = '';
  }

  return { get, countCached, clear, modelId: () => modelId };
}

export function cosine(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
}
