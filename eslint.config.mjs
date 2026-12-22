// Konfiguracja ESLint (płaska, bez zależności – działa z „npx eslint” uruchamianym przez BUILD.cmd).
const browser = Object.fromEntries([
  'window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'indexedDB', 'IDBKeyRange',
  'fetch', 'Request', 'Response', 'Headers', 'URL', 'URLSearchParams', 'Blob', 'File', 'FileReader', 'FormData',
  'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame',
  'queueMicrotask', 'structuredClone', 'crypto', 'TextEncoder', 'TextDecoder', 'atob', 'btoa', 'AbortController',
  'Worker', 'Event', 'CustomEvent', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'HTMLElement',
  'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'Node', 'Element', 'DOMException', 'Image', 'performance',
  'matchMedia', 'getComputedStyle', 'alert', 'confirm', 'prompt', 'print', 'self', 'caches', 'clients', 'globalThis',
  'Intl', 'WebAssembly', 'SharedArrayBuffer', 'Atomics', 'importScripts', 'ReadableStream', 'WritableStream',
  'CompressionStream', 'DecompressionStream', 'scrollTo', 'scrollY', 'innerWidth', 'innerHeight', 'visualViewport', 'speechSynthesis'
].map(name => [name, 'readonly']));

const rules = {
  'no-undef': 'error',
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
  'no-unreachable': 'error',
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-redeclare': 'error',
  'no-self-assign': 'error',
  'no-constant-condition': ['error', { checkLoops: false }],
  'no-constant-binary-expression': 'error',
  'no-unsafe-finally': 'error',
  'no-func-assign': 'error',
  'no-import-assign': 'error',
  'no-dupe-else-if': 'error',
  'no-useless-catch': 'error',
  'no-empty': ['error', { allowEmptyCatch: false }],
  'use-isnan': 'error',
  'valid-typeof': 'error'
};

export default [
  { ignores: ['src/vendor/**', 'dist/**', 'build/**', 'node_modules/**'] },
  {
    files: ['src/**/*.js', 'service-worker.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: browser },
    rules
  },
  {
    files: ['src/embed-core.js', 'src/embed.js', 'src/config.js', 'src/boot.js', 'service-worker.js'],
    languageOptions: { sourceType: 'script' }
  }
];
