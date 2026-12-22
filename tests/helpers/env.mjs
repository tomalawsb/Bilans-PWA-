// Wspólne środowisko testów: atrapy API przeglądarki i import modułów ES programu.
// Moduły importujemy z tym samym parametrem ?v= co przeglądarka, aby wszystkie
// testy i moduły dzieliły jedną instancję (np. obiekt state).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const release = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
export const readProjectFile = file => fs.readFileSync(path.join(root, file), 'utf8');

const storage = new Map();
export const localStorageStub = {
  getItem: key => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key),
  clear: () => storage.clear(),
  key: index => [...storage.keys()][index] ?? null,
  get length() { return storage.size; }
};

const classList = () => ({ add() {}, remove() {}, toggle() {}, contains: () => false });
export function fakeElement(extra = {}) {
  return {
    value: '', textContent: '', innerHTML: '', disabled: false, hidden: false, dataset: {}, style: {},
    classList: classList(), setAttribute(key, value) { this[key] = value; }, removeAttribute() {}, getAttribute() { return null; },
    addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, scrollIntoView() {},
    querySelector: () => null, querySelectorAll: () => [], closest: () => null, appendChild() {}, remove() {},
    ...extra
  };
}

if (!globalThis.window) {
  Object.defineProperty(globalThis, 'localStorage', { value: localStorageStub, configurable: true, writable: true });
  globalThis.window = globalThis;
  globalThis.document = {
    title: '', querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    addEventListener() {}, createElement: () => fakeElement(),
    documentElement: { dataset: {}, style: { setProperty() {} }, classList: classList() },
    body: fakeElement()
  };
  globalThis.location = { href: 'http://localhost/', search: '', origin: 'http://localhost', protocol: 'http:' };
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  if (!globalThis.navigator || !('onLine' in globalThis.navigator)) {
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: false, userAgent: 'node' }, configurable: true });
  }
}

export function moduleUrl(name) {
  const file = name === 'app' ? 'src/app.js' : 'src/modules/' + name + '.js';
  return pathToFileURL(path.join(root, file)).href + '?v=' + release.cache;
}

export const load = name => import(moduleUrl(name));

// Opcjonalne narzędzia z Środowiska\Bilans\cache\node-tools (np. fake-indexeddb).
export async function loadOptionalTool(specifier) {
  const base = process.env.BILANS_NODE_MODULES;
  if (!base) return null;
  const pkgDir = path.join(base, ...specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1));
  if (!fs.existsSync(pkgDir)) return null;
  const sub = specifier.split('/').slice(specifier.startsWith('@') ? 2 : 1).join('/');
  const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
  let entry = sub ? pkg.exports?.['./' + sub] : pkg.exports?.['.'];
  if (entry && typeof entry === 'object') entry = entry.import?.default || entry.import || entry.default;
  if (!entry) entry = sub ? sub + '.js' : (pkg.module || pkg.main || 'index.js');
  return import(pathToFileURL(path.join(pkgDir, entry)).href);
}

export function summaryLine(name, passed, total) {
  console.log((passed === total ? 'OK' : 'BŁĄD') + ': ' + name + ' ' + passed + '/' + total);
}


// Pełniejsza atrapa DOM dla testów przepływów (np. „Zatwierdź wszystkie”): każdy selektor
// zwraca stały element, który zapamiętuje zdarzenia, klasy i atrybuty.
export function richElement(name = '') {
  const listeners = new Map();
  const children = new Map();
  const classes = new Set();
  const attributes = new Map();
  const node = {
    name, value: '', textContent: '', innerHTML: '', disabled: false, hidden: false, checked: false,
    dataset: {}, style: { setProperty() {} },
    classList: {
      add: (...names) => names.forEach(item => classes.add(item)),
      remove: (...names) => names.forEach(item => classes.delete(item)),
      toggle: (item, force) => {
        const on = force === undefined ? !classes.has(item) : Boolean(force);
        if (on) classes.add(item); else classes.delete(item);
        return on;
      },
      contains: item => classes.has(item)
    },
    setAttribute(key, value) { attributes.set(key, String(value)); },
    getAttribute: key => (attributes.has(key) ? attributes.get(key) : null),
    removeAttribute(key) { attributes.delete(key); },
    hasAttribute: key => attributes.has(key),
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    removeEventListener() {},
    fire(type, event = {}) {
      const handlers = listeners.get(type) || [];
      listeners.set(type, []);
      for (const handler of handlers) handler({ target: node, preventDefault() {}, stopPropagation() {}, ...event });
    },
    click() { node.fire('click'); },
    querySelector(selector) {
      if (!children.has(selector)) children.set(selector, richElement(selector));
      return children.get(selector);
    },
    querySelectorAll: () => [],
    closest: () => null,
    appendChild() {}, append() {}, remove() {}, focus() {}, blur() {}, scrollIntoView() {},
    getBoundingClientRect: () => ({ top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0 })
  };
  return node;
}

export function useFakeDom() {
  const nodes = new Map();
  const get = selector => {
    if (!nodes.has(selector)) nodes.set(selector, richElement(selector));
    return nodes.get(selector);
  };
  Object.assign(globalThis.document, {
    querySelector: get,
    getElementById: id => get('#' + id),
    createElement: tag => richElement(tag),
    body: richElement('body')
  });
  return { get };
}

// fake-indexeddb (opcjonalne narzędzie). Zwraca false, gdy go brak – test jest wtedy pomijany.
export async function useFakeIndexedDb() {
  const fake = await loadOptionalTool('fake-indexeddb');
  if (!fake) return false;
  globalThis.indexedDB = fake.indexedDB || fake.default;
  globalThis.IDBKeyRange = fake.IDBKeyRange;
  return true;
}

