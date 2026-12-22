// Dopasowanie tekstowe bez modelu (rezerwa, gdy model znaczeniowy nie jest wczytany).
// Tolerancja literówek (odległość edycyjna, trigramy) i polskich końcówek („biedrze”, „orlenie”).
// Moduł nie ma zależności – używają go dopasowanie sklepów, wyszukiwanie i wykrywanie duplikatów.

export function fold(value) {
  return String(value ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function tokens(value) {
  return fold(value).split(' ').filter(Boolean);
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

function trigrams(word) {
  const padded = '  ' + word + ' ';
  const set = new Set();
  for (let i = 0; i < padded.length - 2; i += 1) set.add(padded.slice(i, i + 3));
  return set;
}

export function dice(a, b) {
  const x = trigrams(a);
  const y = trigrams(b);
  let common = 0;
  for (const gram of x) if (y.has(gram)) common += 1;
  return (2 * common) / (x.size + y.size || 1);
}

function commonPrefix(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return i;
}

// Podobieństwo dwóch słów 0–1: odległość edycyjna, trigramy i wspólny początek
// (polska odmiana: „biedronce”/„biedronka”, „orlenie”/„orlen”, potoczne „biedra”).
export function wordSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const longest = Math.max(a.length, b.length);
  const edit = 1 - levenshtein(a, b) / longest;
  const prefix = commonPrefix(a, b);
  const shorter = Math.min(a.length, b.length);
  const prefixScore = prefix >= 4 ? 0.7 + 0.3 * (prefix / shorter) : (prefix >= 3 && shorter <= 4 ? 0.75 : 0);
  return Math.max(edit, dice(a, b), Math.min(prefixScore, 0.97));
}

// Jak dobrze nazwa (np. sklepu) pasuje do tekstu wpisu: najlepsze okno 1–3 słów tekstu.
export function nameInTextScore(text, name) {
  const words = tokens(text);
  const target = tokens(name);
  if (!words.length || !target.length) return 0;
  const joined = target.join('');
  let best = 0;
  for (let size = 1; size <= Math.min(3, words.length); size += 1) {
    for (let start = 0; start + size <= words.length; start += 1) {
      const window = words.slice(start, start + size);
      const spaced = window.join(' ');
      const glued = window.join('');
      if (glued.length < 2) continue;
      const score = Math.max(wordSimilarity(glued, joined), size === target.length ? wordSimilarity(spaced, target.join(' ')) : 0);
      // Bardzo krótkie słowa (np. „bp”) muszą pasować dokładnie.
      if (joined.length <= 3 && glued !== joined) continue;
      best = Math.max(best, score);
    }
  }
  return best;
}

// Podobieństwo dwóch opisów (zbiory słów, z tolerancją literówek i końcówek), 0–1.
export function textSimilarity(a, b) {
  const x = tokens(a).filter(word => word.length > 1);
  const y = tokens(b).filter(word => word.length > 1);
  if (!x.length || !y.length) return 0;
  const side = (from, to) => from.reduce((sum, word) => sum + Math.max(...to.map(other => wordSimilarity(word, other))), 0) / from.length;
  return (side(x, y) + side(y, x)) / 2;
}
