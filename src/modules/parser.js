import { applyBilansAiRules, inferStandardBilansCategoryFromText, isKnownCategory, normalizeKnownCategory, normalizeStandardBilansCategory } from './categories.js?v=3.0-2212261725';
import { normalizeScope } from './config.js?v=3.0-2212261725';
import { getDeviceId, makeSyncId } from './entry-meta.js?v=3.0-2212261725';
import { isValidDateISO } from './entry-move.js?v=3.0-2212261725';
import { applyLearningToEntry, levenshteinDistance, normalizeText } from './learning.js?v=3.0-2212261725';
import { cleanEntryTags, normalizeTags } from './money.js?v=3.0-2212261725';
import { enrichEntryWithTagRules } from './tag-rules.js?v=3.0-2212261725';
import { getWeekday, todayISO } from './years.js?v=3.0-2212261725';

export const ZLOTY_WORDS = 'złotych|zlotych|złoty|zloty|złote|zlote|zł|zl|pln';
export const GROSZ_WORDS = 'groszy|grosze|grosz|gr';
export const MONEY_NUMBER_PATTERN = "\\d+(?:[\\s.']\\d{3})*(?:[,.]\\d{1,2})?|\\d+(?:[,.]\\d{1,2})?";
// Mnożniki kwot: „2,5 tys”, „3 tys. zł”, „5k”, „1,2 mln”.
const MULTIPLIER_WORDS = 'tysięcy|tysiecy|tysiące|tysiace|tysiąc|tysiac|tys\\.?|milionów|milionow|miliony|milion|mln|k';
const MULTIPLIER_AMOUNT_PATTERN = `(${MONEY_NUMBER_PATTERN})\\s*(${MULTIPLIER_WORDS})(?![\\p{L}\\p{N}])(?:\\s*(?:${ZLOTY_WORDS})(?![\\p{L}\\p{N}]))?`;

function multiplierValue(word) {
  const folded = normalizeText(word).replace(/ł/g, 'l');
  if (folded.startsWith('mln') || folded.startsWith('milion')) return 1000000;
  return 1000;
}

// Liczba z mnożnikiem: część dziesiętna po przecinku lub kropce (np. 2,5 tys = 2500).
function parseMultipliedAmount(numberRaw, word) {
  const raw = String(numberRaw ?? '').trim().replace(/\s+/g, '').replace(/'/g, '');
  const normalized = /^\d+[,.]\d+$/.test(raw) ? raw.replace(',', '.') : raw.replace(/[,.]/g, '');
  const number = Number(normalized);
  if (!Number.isFinite(number) || number <= 0) return null;
  return Math.round(number * multiplierValue(word) * 100) / 100;
}

// „50,-” to zapis kwoty w złotych.
function normalizeDashAmounts(text) {
  return String(text ?? '').replace(/(\d)\s*,-(?![\d])/g, '$1 zł');
}

function normalizeMoneyNumber(raw) {
  let value = String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/'/g, '');

  if (!value) return null;

  const lastComma = value.lastIndexOf(',');
  const lastDot = value.lastIndexOf('.');
  const decimalSeparator = Math.max(lastComma, lastDot);

  if (decimalSeparator >= 0) {
    const fraction = value.slice(decimalSeparator + 1);
    const integer = value.slice(0, decimalSeparator);
    const isDecimal = fraction.length > 0 && fraction.length <= 2;

    if (isDecimal) {
      value = integer.replace(/[,.]/g, '') + '.' + fraction;
    } else {
      value = value.replace(/[,.]/g, '');
    }
  }

  value = value.replace(/[^0-9.]/g, '');
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  return Math.round(number * 100) / 100;
}

function parseMoneyByUnit(numberRaw, unitRaw = '') {
  const number = normalizeMoneyNumber(numberRaw);
  if (!number) return null;

  const normalizedUnit = normalizeText(unitRaw);
  const rawText = String(numberRaw ?? '');
  const hasDecimalPart = /[,.]\d{1,2}\b/.test(rawText);

  if (new RegExp(`^(?:${GROSZ_WORDS})$`, 'i').test(normalizedUnit)) {
    if (hasDecimalPart) return number;
    if (number > 0 && number < 100) return Math.round(number) / 100;
  }

  return number;
}

function combineVoiceSplitAmount(majorRaw, minorRaw) {
  const major = normalizeMoneyNumber(majorRaw);
  const minor = normalizeMoneyNumber(minorRaw);
  if (!major || !minor) return null;

  const grosze = Math.round(minor);
  if (grosze < 0 || grosze > 99) return null;

  return Math.round((Math.trunc(major) + grosze / 100) * 100) / 100;
}

export function parseLooseAmount(raw) {
  const source = normalizeDashAmounts(raw).trim();
  if (!source) return null;

  const multiplied = source.match(new RegExp(`(?<![\\p{L}\\p{N}])${MULTIPLIER_AMOUNT_PATTERN}`, 'iu'));
  if (multiplied) {
    const value = parseMultipliedAmount(multiplied[1], multiplied[2]);
    if (value) return value;
  }

  const splitZlotyPattern = new RegExp(`\\b(${MONEY_NUMBER_PATTERN})\\s*(?:${ZLOTY_WORDS})\\s+(\\d{1,2})\\s*(?:${ZLOTY_WORDS})(?=$|\\s|[.,;:!?])`, 'iu');
  const splitZloty = source.match(splitZlotyPattern);
  if (splitZloty) {
    const combined = combineVoiceSplitAmount(splitZloty[1], splitZloty[2]);
    if (combined) return combined;
  }

  const splitGroszPattern = new RegExp(`\\b(\\d{1,5})\\s*(?:${GROSZ_WORDS})\\s+(\\d{1,2})\\s*(?:${GROSZ_WORDS})(?=$|\\s|[.,;:!?])`, 'iu');
  const splitGrosz = source.match(splitGroszPattern);
  if (splitGrosz) {
    const combined = combineVoiceSplitAmount(splitGrosz[1], splitGrosz[2]);
    if (combined) return combined;
  }

  const compoundPattern = new RegExp(`\\b(${MONEY_NUMBER_PATTERN})\\s*(?:${ZLOTY_WORDS})\\s*(\\d{1,2})\\s*(?:${GROSZ_WORDS})\\b`, 'iu');
  const compound = source.match(compoundPattern);
  if (compound) {
    const zloty = normalizeMoneyNumber(compound[1]);
    const grosze = Number(compound[2]);
    if (zloty && Number.isFinite(grosze)) return Math.round((zloty + grosze / 100) * 100) / 100;
  }

  const unitPattern = new RegExp(`\\b(${MONEY_NUMBER_PATTERN})\\s*(?:(${ZLOTY_WORDS})|(${GROSZ_WORDS}))(?=$|\\s|[.,;:!?])`, 'iu');
  const unitMatch = source.match(unitPattern);
  if (unitMatch) {
    const unit = unitMatch[2] || unitMatch[3] || '';
    return parseMoneyByUnit(unitMatch[1], unit);
  }

  return normalizeMoneyNumber(source);
}

function addDaysISO(baseISO, offset) {
  const date = new Date(`${baseISO}T12:00:00`);
  date.setDate(date.getDate() + offset);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

const MONTHS_PL = {
  stycznia: 1, styczen: 1, styczniu: 1,
  lutego: 2, luty: 2, lutym: 2,
  marca: 3, marzec: 3, marcu: 3,
  kwietnia: 4, kwiecien: 4, kwietniu: 4,
  maja: 5, maj: 5,
  czerwca: 6, czerwiec: 6, czerwcu: 6,
  lipca: 7, lipiec: 7, lipcu: 7,
  sierpnia: 8, sierpien: 8, sierpniu: 8,
  wrzesnia: 9, wrzesien: 9, wrzesniu: 9,
  pazdziernika: 10, pazdziernik: 10, pazdzierniku: 10,
  listopada: 11, listopad: 11, listopadzie: 11,
  grudnia: 12, grudzien: 12, grudniu: 12
};

function parseExplicitDateFromText(text) {
  const source = String(text ?? '');
  const normalized = normalizeText(source);
  const today = todayISO();

  if (/\bprzedwczoraj\b/.test(normalized)) return addDaysISO(today, -2);
  if (/\bwczoraj\b/.test(normalized)) return addDaysISO(today, -1);
  if (/\bjutro\b/.test(normalized)) return addDaysISO(today, 1);
  if (/\bdzisiaj\b|\bdzis\b/.test(normalized)) return today;

  const iso = source.match(/\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/);
  if (iso) {
    const [, year, month, day] = iso;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const numeric = source.match(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])(?:[-/.](20\d{2}|\d{2}))?\b/);
  if (numeric) {
    let [, day, month, year] = numeric;
    if (!year) year = today.slice(0, 4);
    if (year.length === 2) year = `20${year}`;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const monthNames = Object.keys(MONTHS_PL).join('|');
  const named = normalized.match(new RegExp(`\\b(0?[1-9]|[12]\\d|3[01])\\s+(${monthNames})(?:\\s+(20\\d{2}|\\d{2}))?\\b`));
  if (named) {
    let [, day, monthName, year] = named;
    if (!year) year = today.slice(0, 4);
    if (year.length === 2) year = `20${year}`;
    const month = MONTHS_PL[monthName];
    if (month) return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  return null;
}

export function parseDateFromText(text) {
  return parseExplicitDateFromText(text) || todayISO();
}

function parseDateForAmount(source, amountIndex, segmentStart = 0) {
  const text = String(source ?? '');
  const index = Math.max(0, Number(amountIndex) || 0);
  const segmentStartIndex = Math.max(0, Number(segmentStart) || 0);
  const lineStart = Math.max(text.lastIndexOf('\n', index), text.lastIndexOf(';', index));
  const nextLineBreak = text.indexOf('\n', index);
  const nextSemicolon = text.indexOf(';', index);
  const lineEndCandidates = [nextLineBreak, nextSemicolon].filter(pos => pos >= 0);
  const lineEnd = lineEndCandidates.length ? Math.min(...lineEndCandidates) : text.length;
  const localStart = Math.max(lineStart + 1, segmentStartIndex);
  const sameLine = text.slice(localStart, lineEnd);
  const sameLineDate = parseExplicitDateFromText(sameLine);
  if (sameLineDate) return sameLineDate;

  const previousParts = text.slice(0, index).split(/[;,\n]/).reverse();
  for (const part of previousParts) {
    const date = parseExplicitDateFromText(part);
    if (date) return date;
  }

  return parseDateFromText(sameLine || text);
}

// Słownik kategorii parsera lokalnego. Słowa porównujemy po „złożeniu” tekstu
// (małe litery, bez polskich znaków) i od początku wyrazu, z tolerancją końcówek
// odmiany (np. „spodnie/spodni”, „kurtka/kurtki”). Frazy wielowyrazowe – od granicy wyrazu.
const CATEGORY_RULES = [
  { category: 'Usługi', weight: 5, words: ['przychod', 'dochod', 'zarobek', 'zysk', 'utarg', 'wyplata', 'wynagrodzenie', 'pensja', 'zaplata za', 'klient zaplacil', 'zaplacono mi', 'klient', 'fucha', 'naprawa', 'naprawilem', 'naprawilam', 'serwis', 'usluga', 'uslugi', 'telewizor', 'tv', 'fotel masujacy', 'fotela masujacego'] },
  { category: 'Montaże', weight: 4, words: ['montaz', 'instalacja', 'ustawienie', 'konfiguracja', 'robocizna', 'dojazd'] },
  { category: 'Monitoring', weight: 4, words: ['kamera', 'kamery', 'monitoring', 'rejestrator', 'hikvision', 'ezviz', 'dahua', 'ipcam', 'puszka montazowa'] },
  { category: 'Antenowe', weight: 4, words: ['antena', 'anteny', 'antene', 'satelitarna', 'satelitarne', 'konwerter', 'talerz', 'maszt', 'obejma', 'kabel antenowy'] },
  { category: 'Komputerowe', weight: 3, words: ['router', 'tp-link', 'komputer', 'laptop', 'dysk', 'ssd', 'ram', 'plyta glowna', 'procesor', 'mysz', 'klawiatura', 'monitor', 'drukarka', 'toner', 'tusz do drukarki', 'pendrive', 'karta graficzna', 'zasilacz komputerowy'] },
  { category: 'Hurtownia', weight: 3, words: ['hurtownia', 'faktura', 'magazyn', 'towar'] },
  { category: 'Paliwo', weight: 6, words: ['paliwo', 'benzyna', 'diesel', 'ropa', 'lpg', 'orlen', 'bp', 'shell', 'tankowanie', 'zatankowalem', 'zatankowalam', 'stacja paliw', 'circle k', 'lotos', 'moya', 'amic', 'adblue', 'pb95', 'on'] },
  { category: 'Chemia', weight: 5, words: ['chemia', 'proszek', 'plyn do prania', 'plyn do naczyn', 'papier toaletowy', 'recznik papierowy', 'detergent', 'srodki czystosci', 'srodek czystosci', 'domestos', 'mydlo', 'szampon', 'pasta do zebow', 'worki na smieci', 'rossmann', 'hebe', 'kapsulki do prania', 'tabletki do zmywarki'] },
  { category: 'Części', weight: 5, words: ['czesci', 'czesc', 'filtr oleju', 'filtr powietrza', 'olej silnikowy', 'klocki', 'tarcze', 'akumulator', 'opona', 'opony', 'czesci auto', 'wycieraczki', 'swiece zaplonowe', 'zarowka samochodowa', 'plyn do spryskiwaczy'] },
  { category: 'Narzędzia', weight: 5, words: ['narzedzia', 'narzedzie', 'wiertarka', 'wkretarka', 'miernik', 'zaciskarka', 'tester', 'srubokret', 'klucz', 'lutownica', 'mlotek', 'szlifierka', 'wiertla', 'bity', 'poziomica', 'pila', 'castorama', 'leroy merlin', 'obi', 'bricomarche', 'psb'] },
  { category: 'Elektronika', weight: 5, words: ['elektronika', 'tablet', 'komputer', 'laptop', 'kamera', 'router', 'switch', 'dysk', 'ssd', 'ram', 'ladowarka', 'sluchawki', 'glosnik', 'powerbank', 'baterie', 'kabel usb', 'kabel hdmi', 'media expert', 'rtv euro agd', 'x-kom', 'morele'] },
  { category: 'Telefony', weight: 7, words: ['telefon', 'smartfon', 'smartphone', 'iphone', 'samsung galaxy', 'galaxy s', 'redmi', 'komorka', 'etui na tel', 'karta sim', 'doladowanie', 'abonament telefoniczny', 't-mobile', 'heyah'] },
  { category: 'Internetowe', weight: 5, words: ['internet', 'swiatlowod', 'abonament internetowy', 'hosting', 'domena', 'serwer vps'] },
  { category: 'Telewizja', weight: 5, words: ['telewizja', 'netflix', 'canal+', 'polsat box', 'abonament tv', 'disney+', 'hbo max', 'player.pl'] },
  { category: 'Szkoła', weight: 5, words: ['szkola', 'zeszyt', 'podrecznik', 'ksiazka szkolna', 'skladka szkolna', 'rada rodzicow', 'przedszkole', 'wycieczka szkolna', 'obiady w szkole', 'przybory szkolne', 'tornister'] },
  { category: 'Zdrowie', weight: 5, words: ['zdrowie', 'apteka', 'lek', 'leki', 'lekarz', 'badanie', 'dentysta', 'syrop', 'witamina', 'witaminy', 'tabletki', 'recepta', 'okulista', 'rehabilitacja', 'fizjoterapia', 'szczepienie', 'ibuprofen', 'paracetamol'] },
  { category: 'Odzież', weight: 6, words: ['odziez', 'ubranie', 'ubrania', 'ciuchy', 'spodnie', 'spodenki', 'jeansy', 'dzinsy', 'koszula', 'koszulka', 't-shirt', 'bluza', 'sweter', 'kurtka', 'plaszcz', 'marynarka', 'garnitur', 'sukienka', 'spodnica', 'bielizna', 'majtki', 'skarpetki', 'skarpety', 'rajstopy', 'czapka', 'szalik', 'rekawiczki', 'pasek do spodni', 'dres', 'pizama', 'buty', 'butow', 'obuwie', 'adidasy', 'trampki', 'sandaly', 'klapki', 'kapcie', 'kalosze', 'kozaki', 'reserved', 'sinsay', 'cropp', 'house', 'h&m', 'zalando', 'deichmann', 'ccc', 'lumpeks', 'second hand'] },
  { category: 'Firma', weight: 4, words: ['firma', 'na firme', 'vat', 'nip', 'ksiegowosc', 'ksiegowa', 'zus', 'podatek'] },
  { category: 'Mechanik', weight: 4, words: ['mechanik', 'olej', 'opona', 'opony', 'czesci auto', 'naprawa auta', 'samochod', 'warsztat', 'wulkanizacja', 'przeglad auta', 'przeglad techniczny', 'wymiana oleju', 'myjnia'] },
  { category: 'Jedzenie', weight: 5, words: ['makaron', 'chleb', 'bulki', 'bulka', 'pieczywo', 'mleko', 'maslo', 'ser', 'jajka', 'jogurt', 'mieso', 'kurczak', 'karp', 'karpie', 'ryba', 'ryby', 'losos', 'pstrag', 'sledz', 'makrela', 'dorsz', 'tunczyk', 'owoce morza', 'wedlina', 'kielbasa', 'warzywa', 'owoce', 'ziemniaki', 'maka', 'cukier', 'kawa', 'herbata', 'slodycze', 'ciastka', 'napoje', 'hotdog', 'hot dog', 'hot-dog', 'jedzenie', 'spozywcze', 'zakupy spozywcze', 'obiad', 'kolacja', 'sniadanie', 'kebab', 'pizza', 'restauracja', 'kawiarnia', 'mcdonald', 'kfc', 'zabka', 'biedronka', 'lidl', 'dino', 'kaufland', 'auchan', 'carrefour', 'netto', 'stokrotka', 'lewiatan', 'polomarket', 'aldi'] },
  { category: 'Dom', weight: 4, words: ['dom', 'do domu', 'czynsz', 'rachunek domowy', 'prad', 'gaz', 'woda', 'internet domowy', 'mieszkanie', 'meble', 'ikea', 'jysk', 'posciel', 'garnek', 'ogrzewanie', 'opal', 'wegiel', 'pellet', 'wywoz smieci', 'smieci', 'czynsz za mieszkanie'] },
  { category: 'Bank', weight: 5, words: ['bank', 'prowizja', 'odsetki', 'rata', 'kredyt', 'oplata za konto', 'oplata za karte', 'bankomat'] },
  { category: 'Podatki/ZUS', weight: 6, words: ['zus', 'podatek', 'pit', 'vat', 'skarbowy', 'urzad skarbowy', 'skladka zdrowotna', 'skladka zus'] }
];

// Składa tekst do porównań: małe litery, bez znaków diakrytycznych (także ł → l),
// znaki niealfanumeryczne zamienione na spacje.
export function foldText(value) {
  return normalizeText(value).replace(/ł/g, 'l').replace(/[^a-z0-9&+]+/g, ' ').trim();
}

// Czy słowo kluczowe występuje w tekście (z tolerancją polskich końcówek).
export function keywordInText(foldedText, tokens, keyword) {
  const folded = foldText(keyword);
  if (!folded) return false;
  if (folded.includes(' ')) return (' ' + foldedText).includes(' ' + folded);
  if (folded.length <= 3) return tokens.includes(folded);
  const stem = folded.length >= 6 ? folded.slice(0, -2) : folded.length === 5 ? folded.slice(0, -1) : folded;
  return tokens.some(token => token.startsWith(stem) && token.length <= folded.length + 4);
}

function categoryRuleScores(text, context = {}) {
  const normalized = normalizeText(text);
  const folded = foldText(text);
  const tokens = folded.split(' ').filter(Boolean);
  const scores = new Map();
  const addScore = (category, points) => {
    if (!category || !isKnownCategory(category)) return;
    scores.set(category, (scores.get(category) || 0) + points);
  };

  for (const rule of CATEGORY_RULES) {
    let matched = 0;
    for (const word of rule.words) {
      if (keywordInText(folded, tokens, word)) matched += 1;
    }
    if (matched) addScore(rule.category, rule.weight + matched * 2);
  }

  const entryType = context.entryType || detectExplicitEntryType(text);
  const scope = normalizeScope(context.scope || '');

  if (entryType === 'przychód') {
    if (/\b(napraw|serwis|uslug|klient|montaz|ustawieni|konfigurac|dojazd|robocizn)/.test(normalized)) addScore('Usługi', 8);
    if (/\b(kamera|monitoring|rejestrator)/.test(normalized)) addScore('Monitoring', 3);
    if (/\b(antena|konwerter|satelit)/.test(normalized)) addScore('Antenowe', 3);
  }

  if (entryType === 'wydatek') {
    if (/\b(kupil|zakup|towar|hurtown|faktura)/.test(normalized)) addScore('Hurtownia', 2);
  }

  if (scope === 'domowe') addScore('Dom', 3);
  if (scope === 'firmowe' && /\b(klient|uslug|montaz|napraw|kamera|antena|router|towar)/.test(normalized)) addScore('Usługi', 2);

  return [...scores.entries()]
    .map(([category, score]) => ({ category, score }))
    .sort((a, b) => b.score - a.score || a.category.localeCompare(b.category));
}

export function detectCategoryFromRules(text, context = {}) {
  const best = categoryRuleScores(text, context)[0];
  return best?.category || '';
}

// Logika domenowa nie sięga do formularza: typ, rodzaj i kategorię zapasową podaje wywołujący.
export function detectCategory(text, context = {}) {
  return detectCategoryFromRules(text, { entryType: context.entryType || '', scope: context.scope || '' }) || context.fallback || 'Inne';
}

function detectCategoryForParsedEntry(text, scope = 'nieokreślone', entryType = '') {
  const detected = detectCategoryFromRules(text, { entryType, scope });
  if (detected) return normalizeStandardBilansCategory(detected, text, detected);
  const standard = inferStandardBilansCategoryFromText(text);
  if (standard) return normalizeKnownCategory(standard, standard);
  if (normalizeScope(scope) === 'domowe') return 'Dom';
  return 'Inne';
}

export function detectExplicitEntryType(text) {
  const normalized = ` ${normalizeText(text)} `;

  const incomePatterns = [
    /\bprzychod\w*\b/, /\bdochod\w*\b/, /\bzarobek\b/, /\bzarobilem\b/, /\bzarobilam\b/,
    /\bzysk\b/, /\butarg\b/, /\bwynagrodzeni(?:e|a|u|em)\b/, /\bpensj(?:a|e|i)\b/,
    /\bwplyw\w*\b/, /\bwplata\b/, /\bwplynelo\b/, /\bzaplata\s+od\b/, /\bdostalem\b/, /\bdostalam\b/,
    /\botrzymalem\b/, /\botrzymalam\b/, /\bklient\s+zaplacil\b/,
    /\bzaplacono\s+mi\b/, /\bzaplata\s+za\b/, /\bfaktura\s+sprzedaz/,
    /\bsprzedaz\b/, /\bsprzedalem\b/, /\bsprzedalam\b/, /\busluga\s+dla\b/
  ];

  const expensePatterns = [
    /\bwydatek\b/, /\bwydatki\b/, /\bkoszt\b/, /\bkoszty\b/, /\bkoszta\b/, /\bkosztowalo\b/,
    /\bkupilem\b/, /\bkupilam\b/, /\bzakup\b/, /\bzakupy\b/,
    /\bzaplacilem\b/, /\bzaplacilam\b/, /\bwydalem\b/, /\bwydalam\b/,
    /\bparagon\b/, /\bfaktura\s+zakup/
  ];

  if (incomePatterns.some(pattern => pattern.test(normalized))) return 'przychód';
  if (expensePatterns.some(pattern => pattern.test(normalized))) return 'wydatek';
  return '';
}

function detectEntryType(text) {
  return detectExplicitEntryType(text) || 'wydatek';
}

export function detectExplicitScope(text) {
  const explicit = detectExplicitCommands(text).scope;
  if (explicit) return explicit;
  const normalized = normalizeText(text);
  if (/\b(?:domow\w*|prywatn\w*|rodzinn\w*)\b|dla domu|do domu/.test(normalized)) return 'domowe';
  if (/\b(?:firmow\w*|sluzbow\w*|dzialalnosc|nip|vat)\b|na firme|dla firmy/.test(normalized)) return 'firmowe';
  return '';
}

export function detectScope(text, entryType = 'wydatek', category = '') {
  const normalized = normalizeText(text);
  const firmWords = [
    'firmowe', 'firmowy', 'firmowa', 'na firme', 'dla firmy', 'faktura', 'nip', 'vat',
    'koszt firmowy', 'towar', 'hurtownia', 'klient', 'zlecenie', 'usluga', 'robocizna',
    'montaz', 'monitoring', 'kamera', 'antena', 'router', 'dojazd do klienta'
  ];
  const homeWords = [
    'dom', 'domowe', 'domowy', 'domowa', 'do domu', 'dla domu', 'prywatne', 'prywatny', 'prywatna',
    'rodzinne', 'zakupy domowe', 'jedzenie do domu', 'rachunek domowy'
  ];

  if (homeWords.some(word => normalized.includes(word))) return 'domowe';
  if (firmWords.some(word => normalized.includes(word))) return 'firmowe';

  const normalizedCategory = normalizeText(category);
  if (['komputerowe', 'antenowe', 'montaze', 'monitoring', 'hurtownia', 'podatki/zus', 'uslugi'].some(word => normalizedCategory.includes(word))) return 'firmowe';
  if (['dom', 'jedzenie'].some(word => normalizedCategory.includes(word))) return 'domowe';

  if (entryType === 'przychód') return 'firmowe';
  return 'domowe';
}

function detectPaymentMethod(text) {
  const explicitPayment = detectExplicitCommands(text).paymentMethod;
  if (explicitPayment) return explicitPayment;
  const normalized = normalizeText(text);

  if (/\bblik\b|\bbli(?:kiem|ka)?\b/.test(normalized)) return 'blik';

  if (/\bkarta\b|\bkarta platnicza\b|\bkarta debetowa\b|\bkarta kredytowa\b|\bkarta firmowa\b|\bkarta prywatna\b|\bterminal\b|\bterminalem\b|\bplatnosc karta\b|\bzaplacilem karta\b|\bzaplacilam karta\b/.test(normalized)) {
    return 'karta';
  }

  if (/\bbank\b|\bbankiem\b|\bprzelew\b|\bprzelewem\b|\bkonto\b|\bz konta\b|\bna konto\b/.test(normalized)) {
    return 'bank';
  }

  if (/\bgotowka\b|\bgotowkowo\b|\bcash\b|\bdo reki\b|\bw gotowce\b/.test(normalized)) return 'gotówka';

  return 'nieokreślona';
}

const QUANTITY_WORDS = { dwa: 2, dwie: 2, dwoch: 2, dwu: 2, trzy: 3, trzech: 3, cztery: 4, czterech: 4, piec: 5, pieciu: 5, szesc: 6, szesciu: 6 };

function extractQuantity(text) {
  const normalized = normalizeText(text);
  const patterns = [
    /(?:x|×)\s*(\d+(?:[,.]\d+)?)/,
    /\b(\d+(?:[,.]\d+)?)\s*(?:szt|szt\.|sztuk|sztuki|sztuka)\b/,
    /\b(\d+(?:[,.]\d+)?)\s*(?:metry|metrow|m|km)\b/
  ];
  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (match) {
      const quantity = Number(match[1].replace(',', '.'));
      if (Number.isFinite(quantity) && quantity > 0) return quantity;
    }
  }
  const wordMatch = normalized.match(new RegExp(`\\b(${Object.keys(QUANTITY_WORDS).join('|')})\\s+(?:szt|sztuk|rout|kabel|kabl|kamer|ant|telefon|but|spod|koszul|kurt|router)`));
  if (wordMatch) return QUANTITY_WORDS[wordMatch[1]];
  return 1;
}

// Kilogramy jako ilosc: „prawie 10 kg”, „ok. 2,5 kg”, „10 kilogramow”.
function extractKilograms(text) {
  const normalized = normalizeText(text);
  const match = normalized.match(/(prawie|okolo|ok\.|jakies|jakieś)?\s*(\d+(?:[,.]\d+)?)\s*(?:kg|kilogram\w*|kilo)\b/);
  if (!match) return null;
  const kg = Number(match[2].replace(',', '.'));
  if (!Number.isFinite(kg) || kg <= 0) return null;
  return { kg, approx: Boolean(match[1]) };
}

function replacePolishWords(value, words) {
  const escaped = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return String(value ?? '').replace(new RegExp(`(^|[^\\p{L}\\p{N}_])(?:${escaped.join('|')})(?=$|[^\\p{L}\\p{N}_])`, 'giu'), '$1 ');
}

export function cleanDescription(raw) {
  const dateWords = [
    'dzisiaj', 'dziś', 'dzis', 'wczoraj', 'jutro', 'przedwczoraj'
  ];
  const actionWords = [
    'kupiłem', 'kupilem', 'kupiłam', 'kupilam', 'zakup', 'zakupy', 'wydatek', 'wydatki',
    'wydatkowe', 'zapłaciłem', 'zaplacilem', 'zapłaciłam', 'zaplacilam', 'wydałem',
    'wydalem', 'wydałam', 'wydalam', 'koszt', 'kosztowało', 'kosztowalo', 'zarobek',
    'zarobiłem', 'zarobilem', 'przychód', 'przychod', 'dochód', 'dochod', 'dochody', 'zysk',
    'utarg', 'wynagrodzenie', 'pensja', 'wpływ', 'wplyw', 'dostałem', 'dostalem',
    'otrzymałem', 'otrzymalem', 'wpłata', 'wplata', 'paragon'
  ];
  const metaWords = [
    'gotówka', 'gotowka', 'kartą', 'karta', 'blik', 'bank', 'przelew', 'konto', 'firmowe',
    'firmowy', 'firmowa', 'firma', 'na firmę', 'na firme', 'domowe', 'domowy', 'domowa',
    'prywatne', 'prywatny', 'prywatna'
  ];

  let value = String(raw ?? '')
    .replace(/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?\b/g, ' ')
    .replace(/(?:^|[^\p{L}\p{N}_])\d{1,2}\s+(stycznia|styczen|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|wrzesnia|października|pazdziernika|listopada|grudnia)(?:\s+\d{2,4})?(?=$|[^\p{L}\p{N}_])/giu, ' ');

  value = replacePolishWords(value, dateWords);
  value = replacePolishWords(value, actionWords);
  value = replacePolishWords(value, metaWords);

  value = value
    .replace(/[=:+;|]/g, ' ')
    .replace(/(^|\s)(za|po|na|i|oraz|plus)\s*$/giu, ' ')
    .replace(/^\s*(za|po|na|i|oraz|plus)(?=\s|$)/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  value = value.replace(/^[-–—,.]+|[-–—,.]+$/g, '').trim();
  return value;
}

// Słowa, które nie są sensownymi tagami (opis płatności, rodzaju, typu, spójniki).
const TAG_STOP_WORDS = new Set([
  'karta', 'karty', 'karte', 'gotowka', 'gotowki', 'blik', 'blikiem', 'przelew', 'przelewem', 'bank', 'konto', 'konta',
  'firmowe', 'firmowy', 'firmowa', 'firma', 'firmy', 'domowe', 'domowy', 'domowa', 'prywatne', 'prywatny', 'prywatna', 'prywatnie',
  'wydatek', 'wydatki', 'przychod', 'dochod', 'zakup', 'zakupy', 'kupilem', 'kupilam', 'oraz', 'plus', 'razem', 'zlotych', 'zloty',
  'zlote', 'groszy', 'sztuk', 'sztuki', 'dzisiaj', 'wczoraj', 'jutro', 'przedwczoraj', 'dla', 'domu', 'sluzbowe', 'sluzbowy'
]);

function makeTagsFromDescription(description, category) {
  const categoryFolded = foldText(category);
  const words = String(description ?? '')
    .split(/\s+/)
    .map(word => word.replace(/[^\p{L}\p{N}-]/gu, '').toLocaleLowerCase('pl'))
    .filter(word => word.length >= 4 && !/^\d/.test(word))
    .filter(word => !TAG_STOP_WORDS.has(foldText(word)) && foldText(word) !== categoryFolded)
    .slice(0, 3);
  return normalizeTags(words.join(','));
}

// Kanoniczne słowa poleceń poprawiane przy jednej literówce (np. „firmoey” → „firmowe”).
const TYPO_KEYWORDS = ['firmowe', 'firmowy', 'firmowa', 'domowe', 'domowy', 'domowa', 'prywatnie', 'prywatne', 'prywatny', 'wydatek', 'wydatki', 'przychód', 'gotówka', 'gotówką', 'przelew', 'przelewem', 'służbowe'];
const TYPO_FOLDED = TYPO_KEYWORDS.map(word => [word, foldText(word)]);

export function correctKeywordTypos(text) {
  return String(text ?? '').replace(/[\p{L}]{6,}/gu, word => {
    const folded = foldText(word);
    if (TYPO_FOLDED.some(([, known]) => known === folded)) return word;
    const hit = TYPO_FOLDED.find(([, known]) => Math.abs(known.length - folded.length) <= 1 && levenshteinDistance(known, folded) === 1);
    return hit ? hit[0] : word;
  });
}

function rangesOverlap(a, b) {
  return a.index < b.end && b.index < a.end;
}

function findAmountMatches(text) {
  const source = String(text ?? '');
  const matches = [];

  const addMatch = (match, value) => {
    const item = {
      index: match.index,
      end: match.index + match[0].length,
      raw: match[0],
      value
    };
    if (item.value && item.value > 0 && !matches.some(existing => rangesOverlap(existing, item))) {
      matches.push(item);
    }
  };

  const multipliedRegex = new RegExp(`(?<![\\p{L}\\p{N}])${MULTIPLIER_AMOUNT_PATTERN}`, 'giu');
  for (const match of source.matchAll(multipliedRegex)) {
    addMatch(match, parseMultipliedAmount(match[1], match[2]));
  }

  const splitZlotyRegex = new RegExp(`\\b(${MONEY_NUMBER_PATTERN})\\s*(?:${ZLOTY_WORDS})\\s+(\\d{1,2})\\s*(?:${ZLOTY_WORDS})(?=$|\\s|[.,;:!?])`, 'giu');
  for (const match of source.matchAll(splitZlotyRegex)) {
    addMatch(match, combineVoiceSplitAmount(match[1], match[2]));
  }

  const splitGroszRegex = new RegExp(`\\b(\\d{1,5})\\s*(?:${GROSZ_WORDS})\\s+(\\d{1,2})\\s*(?:${GROSZ_WORDS})(?=$|\\s|[.,;:!?])`, 'giu');
  for (const match of source.matchAll(splitGroszRegex)) {
    addMatch(match, combineVoiceSplitAmount(match[1], match[2]));
  }

  const compoundRegex = new RegExp(`\\b(${MONEY_NUMBER_PATTERN})\\s*(?:${ZLOTY_WORDS})\\s*(\\d{1,2})\\s*(?:${GROSZ_WORDS})\\b`, 'giu');
  for (const match of source.matchAll(compoundRegex)) {
    const zloty = normalizeMoneyNumber(match[1]);
    const grosze = Number(match[2]);
    if (zloty && Number.isFinite(grosze)) addMatch(match, Math.round((zloty + grosze / 100) * 100) / 100);
  }

  const numberUnitRegex = new RegExp(`\\b(${MONEY_NUMBER_PATTERN})\\s*(?:(${ZLOTY_WORDS})|(${GROSZ_WORDS}))(?=$|\\s|[.,;:!?])`, 'giu');
  for (const match of source.matchAll(numberUnitRegex)) {
    const unit = match[2] || match[3] || '';
    addMatch(match, parseMoneyByUnit(match[1], unit));
  }

  const unitNumberRegex = new RegExp(`(?:${ZLOTY_WORDS})\\s*(${MONEY_NUMBER_PATTERN})`, 'giu');
  for (const match of source.matchAll(unitNumberRegex)) {
    addMatch(match, parseMoneyByUnit(match[1], 'zł'));
  }

  // Kwota bez „zł”: tylko w liniach (lub częściach po średniku), w których nie ma
  // kwoty z jednostką. Dzięki temu w liście „Dino 45 zł\nbiedronka 32,50” druga
  // pozycja nie ginie. Pomijamy daty, ilości (szt., m, x2) i liczebniki przed rzeczownikiem ilości.
  const bareRegex = /(?<![\p{L}\p{N}.,:\/-])(\d{1,3}(?:[ \u00a0]\d{3})+(?:[,.]\d{1,2})?|\d+(?:[,.]\d{1,2})?)(?![\p{L}\p{N}]|[.,:\/-]\d|\s*(?:szt|sztuk|m\b|metr|km|kg|l\b|x\b|×|%|r\.|rok|roku))/giu;
  const unitMatches = [...matches];
  let lineStart = 0;
  for (const line of source.split(/[;\n]/)) {
    const lineEnd = lineStart + line.length;
    if (!unitMatches.some(item => item.index < lineEnd && item.end > lineStart)) {
      for (const match of line.matchAll(bareRegex)) {
        addMatch({ ...match, 0: match[0], index: lineStart + match.index }, normalizeMoneyNumber(match[1]));
      }
    }
    lineStart = lineEnd + 1;
  }

  return matches.sort((a, b) => a.index - b.index);
}

function takeBeforeDescription(text, from, to) {
  let part = text.slice(from, to);
  const separatorMatches = [...part.matchAll(/(?:[;\n,]|\s+(?:i|oraz|plus)\s+)/giu)];
  const lastSeparator = separatorMatches.at(-1);
  if (lastSeparator) part = part.slice(lastSeparator.index + lastSeparator[0].length);
  return cleanDescription(part);
}

function takeAfterDescription(text, from, to) {
  // Nie ucinamy opisu po przecinku ani po „i”, bo dyktowanie często daje:
  // „100 zł przychód, naprawa telewizora i fotela masującego”.
  // Granicą kolejnej pozycji jest następna rozpoznana kwota, średnik albo nowa linia.
  let part = text.slice(from, to);
  const firstHardSeparator = part.search(/[;\n]/);
  if (firstHardSeparator >= 0) part = part.slice(0, firstHardSeparator);
  return cleanDescription(part);
}

function takeBeforeContext(text, from, to) {
  let part = text.slice(from, to);
  const separatorMatches = [...part.matchAll(/(?:[;\n,]|\s+(?:i|oraz|plus)\s+)/giu)];
  const lastSeparator = separatorMatches.at(-1);
  if (lastSeparator) part = part.slice(lastSeparator.index + lastSeparator[0].length);
  return part.replace(/^[\s,.;:–—-]+|[\s,.;:–—-]+$/g, '').trim();
}

function takeAfterContext(text, from, to) {
  let part = text.slice(from, to);
  const firstHardSeparator = part.search(/[;\n]/);
  if (firstHardSeparator >= 0) part = part.slice(0, firstHardSeparator);

  // Jeżeli po kwocie jest tylko znacznik następnej pozycji, np. „wydatek domowy”,
  // nie dopinamy go do bieżącej pozycji, bo psuje rodzaj i kategorię.
  if (!cleanDescription(part)) return '';

  return part.replace(/^[\s,.;:–—-]+|[\s,.;:–—-]+$/g, '').trim();
}

// ===== Jawne polecenia użytkownika (etap 1 i 4 potoku rozpoznawania) =====
// Kolejność potoku: tekst → jawne polecenia → parser lokalny → AI → ponowne
// nałożenie jawnych poleceń → walidacja → wynik. Jawnych słów AI nie może zmienić.
const EXPLICIT_PAYMENT_RULES = [
  { value: 'blik', pattern: /\bblik(?:iem|a|u)?\b/ },
  { value: 'bank', pattern: /\bz\s+konta\b|\bprzelew(?:em|u)?\b|\bbank(?:iem|owo)?\b/ },
  { value: 'karta', pattern: /\bkart(?:a|e|y|ami)\b/ },
  { value: 'gotówka', pattern: /\bgotowk(?:a|e|i|owo)\b|\bw\s+gotowce\b/ }
];
const EXPLICIT_SCOPE_RULES = [
  { value: 'firmowe', pattern: /\bfirmow\w*\b|\bdo\s+firmy\b|\bna\s+firme\b|\bdla\s+firmy\b|\bsluzbow\w*\b/ },
  { value: 'domowe', pattern: /\bdomow\w*\b|\bprywatn\w*\b|\bdo\s+domu\b|\bdla\s+domu\b/ }
];

export function detectExplicitCommands(text = '') {
  const normalized = ` ${normalizeText(text).replace(/ł/g, 'l')} `;
  const firstHit = rules => {
    let best = null;
    for (const rule of rules) {
      const match = normalized.match(rule.pattern);
      if (match && (best === null || match.index < best.index)) best = { value: rule.value, index: match.index };
    }
    return best ? best.value : '';
  };
  return {
    paymentMethod: firstHit(EXPLICIT_PAYMENT_RULES),
    scope: firstHit(EXPLICIT_SCOPE_RULES),
    entryType: detectExplicitEntryType(text)
  };
}

export function applyExplicitUserRules(entry = {}, commands = {}) {
  const next = { ...entry };
  const locked = [];
  if (commands.paymentMethod) { next.paymentMethod = commands.paymentMethod; locked.push('płatność'); }
  if (commands.scope) { next.scope = commands.scope; locked.push('rodzaj'); }
  if (commands.entryType) { next.entryType = commands.entryType; locked.push('typ'); }
  next.explicitLocked = locked;
  return next;
}

export function validateParsedEntry(entry = {}) {
  const next = { ...entry };
  const amount = Number(next.amount);
  next.amount = Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0;
  if (!['wydatek', 'przychód'].includes(next.entryType)) next.entryType = 'wydatek';
  next.scope = normalizeScope(next.scope);
  if (!['nieokreślona', 'gotówka', 'karta', 'bank', 'blik', 'inne'].includes(next.paymentMethod)) next.paymentMethod = 'nieokreślona';
  if (!isKnownCategory(next.category)) next.category = normalizeKnownCategory(next.category, 'Inne');
  if (!isValidDateISO(next.entryDate)) next.entryDate = todayISO();
  next.weekday = getWeekday(next.entryDate);
  next.description = String(next.description || '').trim() || 'Wpis z tekstu';
  next.tags = cleanEntryTags(next.tags, next.category);
  return next;
}

// ===== Segmenty pozycji =====
// Jedynym przecinakiem pozycji jest przecinek (poza przecinkiem dziesietnym
// w kwocie, np. 13,50). Srednik i nowa linia tez rozdzielaja pozycje, bo tak
// wkleja sie listy. Slowa „wydatek domowy/firmowy”, „karta/gotowka” moga stac
// w dowolnym miejscu segmentu i naleza do tej pozycji; zadne slowo kluczowe
// nie wyznacza granicy zakupu. Naglowek z dwukropkiem albo linia bez kwoty na
// poczatku („Wydatki firmowe”) dziedziczy sie na wszystkie pozycje.
function splitSegments(source) {
  const segments = [];
  let current = '';
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const decimalComma = ch === ',' && /\d/.test(source[i - 1] || '') && /\d/.test(source[i + 1] || '');
    if ((ch === ',' && !decimalComma) || ch === ';' || ch === '\n') {
      if (current.trim()) segments.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) segments.push(current.trim());
  return segments;
}

// Cena jednostkowa: „po 150 zl”, „30 zl za kilo”, „50 zl za sztuke”, „30 zl/kg”.
// Kwota zaplacona jest kotwica wpisu; cena jednostkowa nigdy nie tworzy
// osobnej pozycji, gdy w segmencie jest kwota laczna.
function classifyAmount(segment, match) {
  const before = normalizeText(segment.slice(0, match.index));
  const after = normalizeText(segment.slice(match.end));
  const afterKind = after.match(/^\s*(?:\/\s*)?(?:za\s+)?(kilo|kg|kilogram\w*|sztuke|sztuka|szt|metr|m|litr|l)\b/);
  if (/^\s*\/\s*(kg|kilo|szt|m|l)\b/.test(after)) {
    return { unit: true, kind: /kg|kilo/.test(after.slice(0, 8)) ? 'kg' : 'szt' };
  }
  if (/^\s+za\s+(kilo|kg|kilogram\w*)\b/.test(after)) return { unit: true, kind: 'kg' };
  if (/^\s+za\s+(sztuke|sztuka|szt|metr|m|litr|l)\b/.test(after)) return { unit: true, kind: 'szt' };
  if (/\bpo\s*$/.test(before)) return { unit: true, kind: extractKilograms(segment) && !/\bszt/.test(before) ? 'kg' : 'szt' };
  if (/\bjednostkow\w*\s*$/.test(before) || /^\s+jednostkow/.test(after)) return { unit: true, kind: 'szt' };
  void afterKind;
  return { unit: false, kind: '' };
}

function segmentDescription(segment, amounts) {
  let text = segment;
  // Usuwamy kwoty od konca, zeby indeksy sie nie przesuwaly.
  for (const match of [...amounts].sort((a, b) => b.index - a.index)) {
    text = text.slice(0, match.index) + ' ' + text.slice(match.end);
  }
  text = text
    .replace(/\bza\s+(kilo|kg|kilogram\w*|sztuke|sztuka|szt|metr|litr)\b/giu, ' ')
    .replace(/\b(prawie|około|okolo|ok\.|jakieś|jakies)\s*\d+(?:[,.]\d+)?\s*(kg|kilogram\w*|kilo)\b/giu, ' ')
    .replace(/\b\d+(?:[,.]\d+)?\s*(kg|kilogram\w*)\b/giu, ' ')
    .replace(/\s+([.])\s+/g, ' ')
    .replace(/\bpo\s*$/iu, ' ');
  let description = cleanDescription(text);
  // „karpie 5 sztuk karpia” -> „karpie 5 sztuk”: odrzucamy powtorzony rdzen na koncu.
  const words = description.split(' ').filter(Boolean);
  if (words.length > 2) {
    const stems = words.slice(0, -1).map(word => foldText(word).slice(0, 4));
    if (stems.includes(foldText(words.at(-1)).slice(0, 4))) description = words.slice(0, -1).join(' ');
  }
  return description;
}

export function parseNaturalText(rawText) {
  const source = correctKeywordTypos(normalizeDashAmounts(rawText))
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .trim();
  if (!source) throw new Error('Wpisz tekst do rozpoznania.');

  let segments = splitSegments(source);
  // Naglowek z dwukropkiem: „Wydatki firmowe: paliwo 300 zl karta, kurtka 250 zl”.
  let headerText = '';
  const colonIndex = segments[0]?.indexOf(':') ?? -1;
  if (colonIndex > 0 && !findAmountMatches(segments[0].slice(0, colonIndex)).length) {
    headerText = segments[0].slice(0, colonIndex);
    segments[0] = segments[0].slice(colonIndex + 1).trim();
    segments = segments.filter(Boolean);
  }
  // Linia naglowkowa bez kwoty na poczatku dziedziczy sie na pozycje.
  if (!headerText && segments.length > 1 && !findAmountMatches(segments[0]).length) {
    headerText = segments[0];
    segments = segments.slice(1);
  }
  const headerCommands = detectExplicitCommands(headerText);
  const headerDate = headerText ? parseExplicitDateFromText(headerText) : null;

  // Segment bez kwoty po pierwszej pozycji to dopowiedzenie opisu poprzedniej
  // (np. po przecinku „prawie 10 kg karpia” bez kwoty), nie osobny zakup.
  const merged = [];
  for (const segment of segments) {
    if (merged.length && !findAmountMatches(segment).length) {
      merged[merged.length - 1] += ' ' + segment;
    } else {
      merged.push(segment);
    }
  }
  segments = merged;

  const drafts = [];
  let previousDate = headerDate;
  for (const segment of segments) {
    const amounts = findAmountMatches(segment).map(match => ({ ...match, ...classifyAmount(segment, match) }));
    if (!amounts.length) continue;
    const segmentCommands = detectExplicitCommands(segment);
    const commands = {
      paymentMethod: segmentCommands.paymentMethod || headerCommands.paymentMethod,
      scope: segmentCommands.scope || headerCommands.scope,
      entryType: segmentCommands.entryType || headerCommands.entryType
    };
    const kgInfo = extractKilograms(segment);
    let quantity = extractQuantity(segment);
    const unitAmounts = amounts.filter(item => item.unit);
    let totals = amounts.filter(item => !item.unit);
    // „2 routery po 150 zl”: gola liczba przed rzeczownikiem to ilosc, nie kwota.
    if (unitAmounts.length && totals.length) {
      const quantityLike = totals.filter(item => /^\d+(?:[,.]\d+)?$/.test(item.raw.trim())
        && /^\s+[\p{L}]/u.test(segment.slice(item.end)) && item.index < unitAmounts[0].index);
      if (quantityLike.length && totals.length > quantityLike.length || (quantityLike.length && unitAmounts.length)) {
        if (quantity === 1) quantity = quantityLike[0].value;
        totals = totals.filter(item => !quantityLike.includes(item));
      }
    }

    if (quantity === 1 && unitAmounts.length) {
      const beforeUnit = segment.slice(0, unitAmounts[0].index);
      const nounQuantity = beforeUnit.match(/(\d+(?:[,.]\d+)?)\s+[\p{L}]/u);
      if (nounQuantity) quantity = Number(nounQuantity[1].replace(',', '.')) || 1;
    }
    const entryDate = parseExplicitDateFromText(segment) || previousDate || todayISO();
    previousDate = entryDate;
    const entryType = commands.entryType || detectEntryType(segment);
    const paymentMethod = commands.paymentMethod || detectPaymentMethod(segment);
    const preliminaryCategory = detectCategoryFromRules(segment, { entryType }) || 'Inne';
    const scope = commands.scope || detectScope(segment, entryType, preliminaryCategory);
    const category = detectCategoryForParsedEntry(segment, scope, entryType);
    const explicitType = commands.entryType;

    // Jedna pozycja na kwote laczna; bez kwoty lacznej suma z ceny jednostkowej.
    const jobs = totals.length
      ? totals.map((total, jobIndex) => ({ total: total.value, computed: false, part: totals.length > 1 ? segment.slice(jobIndex === 0 ? 0 : totals[jobIndex - 1].end, jobIndex + 1 < totals.length ? totals[jobIndex + 1].index : segment.length) : segment }))
      : unitAmounts.map(unit => ({
        total: Math.round(unit.value * (unit.kind === 'kg' ? (kgInfo?.kg || 1) : quantity) * 100) / 100,
        computed: true
      }));

    for (const job of jobs) {
      const amount = Math.round(job.total * 100) / 100;
      if (!(amount > 0)) continue;
      const unitPerPiece = unitAmounts.find(item => item.kind === 'szt')?.value
        || (quantity > 1 ? Math.round(amount / quantity * 100) / 100 : amount);
      const pricePerKg = unitAmounts.find(item => item.kind === 'kg')?.value
        || (kgInfo ? Math.round(amount / kgInfo.kg * 100) / 100 : null);
      const descriptionPart = totals.length > 1 ? (job.part || segment).split(/\s+(?:i|oraz|plus)\s+/iu)[0] : (job.part || segment);
      const description = segmentDescription(descriptionPart, findAmountMatches(descriptionPart)) || 'Wpis z tekstu';
      const baseEntry = enrichEntryWithTagRules({
        entryDate,
        weekday: getWeekday(entryDate),
        entryType,
        category,
        scope,
        amount,
        unitAmount: unitPerPiece,
        quantity,
        ...(kgInfo ? { quantityKg: kgInfo.kg, quantityKgApprox: kgInfo.approx } : {}),
        ...(pricePerKg ? { pricePerKg } : {}),
        paymentMethod,
        description,
        originalText: segment,
        tags: makeTagsFromDescription(description, category),
        syncId: makeSyncId('entry'),
        sourceDeviceId: getDeviceId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }, { overrideCategory: true, overrideType: !explicitType });

      const learnedEntry = applyLearningToEntry(baseEntry, {
        originalCategory: baseEntry.category,
        sourceText: segment
      });
      if (explicitType) learnedEntry.entryType = explicitType;
      const finalEntry = validateParsedEntry(applyExplicitUserRules(applyBilansAiRules(learnedEntry, segment), commands));
      const paymentDefaulted = finalEntry.paymentMethod === 'nieokreślona';
      if (paymentDefaulted) finalEntry.paymentMethod = 'gotówka';
      drafts.push({
        ...finalEntry,
        ...(paymentDefaulted ? { paymentDefaulted: true } : {}),
        recognitionMethod: learnedEntry.learningAppliedRuleId ? 'nauka' : 'parser',
        learningOriginalCategory: finalEntry.category || 'Inne',
        learningOriginalType: finalEntry.entryType || '',
        learningOriginalScope: normalizeScope(finalEntry.scope),
        learningOriginalPaymentMethod: finalEntry.paymentMethod || '',
        learningSourceText: segment,
        explicitCommands: commands
      });
    }
  }

  if (!drafts.length) throw new Error('Nie znalazłem kwoty. Podaj np. „120 zł” albo „12,50 zł”.');
  return drafts.filter(item => item.amount > 0 && item.description);
}
