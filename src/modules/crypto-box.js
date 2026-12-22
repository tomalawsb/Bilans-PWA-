// S7: opcjonalne szyfrowanie kopii w Dropbox – AES-GCM 256, klucz z hasła przez PBKDF2-SHA256.
// Hasło nie jest nigdzie zapisywane; bez niego zaszyfrowanej kopii nie da się odczytać.
export const ENCRYPTED_SCHEMA = 'portfel-pro-encrypted-v1';
export const PBKDF2_ITERATIONS = 310000;

function toBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function fromBase64(text) {
  const binary = atob(String(text || ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function deriveKey(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isEncryptedEnvelope(value) {
  return Boolean(value && typeof value === 'object' && value.schema === ENCRYPTED_SCHEMA && typeof value.data === 'string');
}

export async function encryptJson(payload, passphrase, iterations = PBKDF2_ITERATIONS) {
  if (!passphrase) throw new Error('Brak hasła szyfrowania.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);
  const plain = new TextEncoder().encode(JSON.stringify(payload));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return {
    schema: ENCRYPTED_SCHEMA,
    cipher: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(cipher)
  };
}

export async function decryptJson(envelope, passphrase) {
  if (!isEncryptedEnvelope(envelope)) return envelope;
  if (!passphrase) throw new Error('Plik w Dropbox jest zaszyfrowany. Podaj hasło szyfrowania.');
  const iterations = Number(envelope.iterations) || PBKDF2_ITERATIONS;
  try {
    const key = await deriveKey(passphrase, fromBase64(envelope.salt), iterations);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(envelope.iv) }, key, fromBase64(envelope.data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch (_) {
    const error = new Error('Złe hasło szyfrowania albo uszkodzony plik w Dropbox.');
    error.code = 'DROPBOX_DECRYPT';
    throw error;
  }
}
