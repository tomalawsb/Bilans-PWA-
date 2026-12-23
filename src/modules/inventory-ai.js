import { getAiSettings, getSelectedAiModel } from './ai-settings.js?v=3.0-2312260913';
import { normalizeStandardBilansCategory } from './categories.js?v=3.0-2312260913';
import { normalizeScope } from './config.js?v=3.0-2312260913';
import { el } from './dom.js?v=3.0-2312260913';
import { isValidDateISO } from './entry-move.js?v=3.0-2312260913';
import { reloadEntries } from './form.js?v=3.0-2312260913';
import { applyInventoryMovementsFromPending } from './inventory-actions.js?v=3.0-2312260913';
import { forceInventoryPendingManualReview, getInventoryCandidates, getInventoryItems, inferInventoryCategory, inventoryEntryHash, inventoryEntryKey, normalizeInventoryCategory, normalizeInventoryProductName, saveInventoryPending, setInventoryBusy, setInventoryStatus } from './inventory-store.js?v=3.0-2312260913';
import { renderInventory, showInventoryPendingPopup } from './inventory-ui.js?v=3.0-2312260913';
import { isNetworkAvailable, normalizeInventoryConfidence, reportError, showMessage } from './ui-common.js?v=3.0-2312260913';

function buildInventoryAiPrompt(entries) {
  const compactEntries = entries.map(entry => ({
    id_wpisu: inventoryEntryKey(entry),
    data: entry.entryDate,
    typ: entry.entryType,
    obszar: normalizeScope(entry.scope),
    kategoria: normalizeStandardBilansCategory(entry.category || '', `${entry.description || ''} ${entry.originalText || ''}`, entry.category || 'Inne'),
    kwota: Number(entry.amount || 0),
    opis: String(entry.description || ''),
    tekst_zrodlowy: String(entry.originalText || ''),
    tagi: Array.isArray(entry.tags) ? entry.tags.join(', ') : String(entry.tags || '')
  }));
  return `Jesteś modułem AI w polskiej aplikacji Portfel PRO. Masz przygotować uporządkowany wynik dla bilansu i magazynu. Zwróć wyłącznie JSON zgodny ze schematem.

Standard wpisu do bilansu:
- typ_bilansu: wydatek albo przychód.
- obszar_bilansu: domowe, firmowe albo nieokreślone.
- kategoria_bilansu wybieraj głównie z: Jedzenie, Chemia, Paliwo, Części, Narzędzia, Elektronika, Usługi, Szkoła, Zdrowie, Firma, Inne.
- kwota, opis, data, pewnosc_wpisu i uwagi mają pomagać użytkownikowi sprawdzić wpis przed zapisem.

Reguły bilansu:
- Paragon spożywczy, market, Biedronka, Lidl, Dino, Żabka → zwykle wydatek / domowe / Jedzenie.
- Chemia gospodarcza → zwykle wydatek / domowe / Chemia, chyba że opis jasno mówi o firmie.
- Faktura na działalność, NIP, VAT, zakup do pracy, sprzęt do montażu → zwykle firmowe.
- Paliwo, Orlen, BP, Shell → Paliwo.
- Części samochodowe → Części.
- Narzędzia → Narzędzia.
- Elektronika, router, kamera, rejestrator, dysk, komputer → Elektronika albo właściwy ruch magazynowy.
- Nie twórz dziwnych kategorii, jeśli pasuje jedna ze standardowych.
- Jeżeli dane są nieczytelne albo niepewne, wpisz to w uwagi i obniż pewnosc_wpisu.

Reguły magazynu:
- Wydatek firmowy dodaje towar do magazynu tylko wtedy, gdy opis oznacza zakup towaru/materiału na magazyn, do sprzedaży albo do zużycia przy montażu.
- Przychód firmowy zdejmuje towar z magazynu tylko wtedy, gdy opis jasno mówi o sprzedaży, odsprzedaży, wydaniu z magazynu albo montażu ze sprzedażą towaru.
- Sam montaż, instalacja, konfiguracja, serwis albo robocizna bez słowa sprzedaż nie zdejmuje towaru.
- Paliwo, ZUS, podatki, księgowość, parking, telefon, internet i typowe koszty firmowe nie są ruchem magazynowym.
- Liczby techniczne typu 5MP, 8 kanałów, 12V, 1TB nie są ilością.
- Jeśli nie masz pewności, ustaw decyzja = wymaga_sprawdzenia.
- Decyzje: dodaj_do_magazynu, zdejmij_z_magazynu, zwrot_do_magazynu, zwrot_do_sklepu, brak_ruchu, wymaga_sprawdzenia.
- Jednostki: szt, m, rolka, komplet, opakowanie.

Wpisy:
${JSON.stringify(compactEntries, null, 2)}`;
}

function getInventoryResponseSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      analiza: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id_wpisu: { type: 'string' },
            typ_bilansu: { type: 'string', enum: ['wydatek', 'przychód'] },
            obszar_bilansu: { type: 'string', enum: ['domowe', 'firmowe', 'nieokreślone'] },
            kategoria_bilansu: { type: 'string' },
            kwota: { type: ['number', 'null'] },
            opis: { type: ['string', 'null'] },
            data: { type: ['string', 'null'] },
            pewnosc_wpisu: { type: 'number' },
            uwagi: { type: 'string' },
            decyzja: { type: 'string', enum: ['dodaj_do_magazynu', 'zdejmij_z_magazynu', 'zwrot_do_magazynu', 'zwrot_do_sklepu', 'brak_ruchu', 'wymaga_sprawdzenia'] },
            produkt: { type: ['string', 'null'] },
            ilosc: { type: ['number', 'null'] },
            jednostka: { type: ['string', 'null'] },
            cena_jednostkowa: { type: ['number', 'null'] },
            pewnosc: { type: 'number' },
            powod: { type: 'string' }
          },
          required: ['id_wpisu', 'typ_bilansu', 'obszar_bilansu', 'kategoria_bilansu', 'kwota', 'opis', 'data', 'pewnosc_wpisu', 'uwagi', 'decyzja', 'produkt', 'ilosc', 'jednostka', 'cena_jednostkowa', 'pewnosc', 'powod']
        }
      }
    },
    required: ['analiza']
  };
}

function extractJsonObject(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('AI zwróciła pustą odpowiedź.');
  try { return JSON.parse(raw); } catch (error) { reportError('inventory-ai:extractJsonObject', error, { silent: true }); }
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) return JSON.parse(raw.slice(start, end + 1));
  throw new Error('AI nie zwróciła poprawnego JSON.');
}

export async function callJsonAi({ prompt, schema, schemaName = 'structured_response' }) {
  if (!isNetworkAvailable()) throw new Error('Funkcja zewnętrznego AI wymaga internetu. Pozostałe dane programu nadal działają lokalnie.');
  const settings = getAiSettings();
  const model = getSelectedAiModel(settings);
  if (!settings.apiKey) throw new Error('Brak klucza API. Wpisz go w Ustawieniach AI.');
  if (!model) throw new Error('Wybierz model AI w ustawieniach.');

  if (settings.provider === 'openai') {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [
          { role: 'system', content: 'Zwracasz wyłącznie JSON. Nie dodawaj komentarzy poza JSON.' },
          { role: 'user', content: prompt }
        ],
        response_format: {
          type: 'json_schema',
          json_schema: { name: schemaName, strict: true, schema }
        }
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload?.error?.message || `OpenAI zwróciło błąd HTTP ${response.status}.`);
    return extractJsonObject(payload?.choices?.[0]?.message?.content || '');
  }

  // S5: klucz w nagłówku, nie w adresie URL (nie trafia do logów i historii).
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey },
    body: JSON.stringify({
      generationConfig: { temperature: 0, responseMimeType: 'application/json' },
      contents: [{ role: 'user', parts: [{ text: prompt }] }]
    })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error?.message || `Gemini zwróciło błąd HTTP ${response.status}.`);
  const text = payload?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
  return extractJsonObject(text);
}

async function callInventoryAi(entries) {
  return callJsonAi({
    prompt: buildInventoryAiPrompt(entries),
    schema: getInventoryResponseSchema(),
    schemaName: 'inventory_analysis'
  });
}

function normalizeAiDecision(raw, entryByKey) {
  const entry = entryByKey.get(String(raw?.id_wpisu || ''));
  if (!entry) return null;
  const decision = String(raw.decyzja || 'wymaga_sprawdzenia');
  const product = normalizeInventoryProductName(raw.produkt || '');
  const quantity = Number(raw.ilosc || 0);
  const unit = String(raw.jednostka || 'szt').trim() || 'szt';
  const confidence = normalizeInventoryConfidence(raw.pewnosc);
  const entryConfidence = normalizeInventoryConfidence(raw.pewnosc_wpisu ?? raw.pewnosc);
  const sourceText = [raw.opis, raw.uwagi, raw.powod, entry.description, entry.originalText, entry.category].filter(Boolean).join(' ');
  const bilansCategory = normalizeStandardBilansCategory(raw.kategoria_bilansu || entry.category || '', sourceText, entry.category || 'Inne');
  const bilansType = raw.typ_bilansu === 'przychód' ? 'przychód' : 'wydatek';
  const bilansScope = normalizeScope(raw.obszar_bilansu || entry.scope || 'nieokreślone');
  const unitCost = Number(raw.cena_jednostkowa || 0) || (quantity > 0 ? Number(entry.amount || 0) / quantity : 0);
  return {
    entry,
    id_wpisu: inventoryEntryKey(entry),
    entryHash: inventoryEntryHash(entry),
    decision,
    product,
    category: normalizeInventoryCategory(inferInventoryCategory(product)),
    quantity,
    unit,
    unitCost,
    confidence,
    reason: String(raw.powod || raw.uwagi || '').trim(),
    bilans: {
      entryType: bilansType,
      scope: bilansScope,
      category: bilansCategory,
      amount: Number(raw.kwota || entry.amount || 0),
      description: String(raw.opis || entry.description || '').trim(),
      entryDate: isValidDateISO(raw.data) ? raw.data : entry.entryDate,
      confidence: entryConfidence,
      notes: String(raw.uwagi || '').trim()
    }
  };
}

// 3.0: wpis z pozycją magazynu wybraną przy zapisie (pole inventoryProduct) – ruch przygotowany bez zewnętrznej AI.
// Wydatek (zakup) = przyjęcie na magazyn, przychód (sprzedaż) = wydanie z magazynu.
export function linkedInventoryDecision(entry, items = []) {
  const product = normalizeInventoryProductName(entry?.inventoryProduct || '');
  if (!product) return null;
  const item = (items || []).find(candidate => String(candidate?.name || '').trim().toLowerCase() === product.toLowerCase());
  const quantity = Number(entry.quantity) > 0 ? Number(entry.quantity) : 1;
  const decision = entry.entryType === 'przychód' ? 'zdejmij_z_magazynu' : 'dodaj_do_magazynu';
  return {
    entry,
    id_wpisu: inventoryEntryKey(entry),
    entryHash: inventoryEntryHash(entry),
    decision,
    product: item?.name || product,
    category: normalizeInventoryCategory(item?.category || inferInventoryCategory(product)),
    quantity,
    unit: item?.unit || 'szt',
    unitCost: Math.round(((Number(entry.unitAmount) || (Number(entry.amount) || 0) / quantity)) * 100) / 100,
    confidence: 1,
    reason: 'Pozycja magazynu wybrana przy zapisie wpisu (bez AI).',
    linked: true,
    movementType: decisionToMovementType(decision),
    canApply: true,
    bilans: {
      entryType: entry.entryType === 'przychód' ? 'przychód' : 'wydatek',
      scope: normalizeScope(entry.scope),
      category: entry.category || 'Inne',
      amount: Number(entry.amount || 0),
      description: String(entry.description || '').trim(),
      entryDate: entry.entryDate,
      confidence: 1,
      notes: ''
    }
  };
}

export function decisionToMovementType(decision) {
  if (['dodaj_do_magazynu', 'zwrot_do_magazynu'].includes(decision)) return 'in';
  if (['zdejmij_z_magazynu', 'zwrot_do_sklepu'].includes(decision)) return 'out';
  return '';
}

function buildPendingInventoryAnalysis(aiPayload, candidates) {
  const minConfidence = Math.max(0, Math.min(100, Number(el.inventoryMinConfidence?.value || 85))) / 100;
  const entryByKey = new Map(candidates.map(entry => [inventoryEntryKey(entry), entry]));
  const decisions = Array.isArray(aiPayload?.analiza) ? aiPayload.analiza.map(item => normalizeAiDecision(item, entryByKey)).filter(Boolean) : [];
  const results = decisions.map(item => {
    const movementType = decisionToMovementType(item.decision);
    const canApply = Boolean(movementType && item.product && item.quantity > 0 && item.confidence >= minConfidence);
    return { ...item, movementType, canApply };
  });
  const returned = new Set(results.map(item => item.id_wpisu));
  for (const entry of candidates) {
    const key = inventoryEntryKey(entry);
    if (!returned.has(key)) {
      results.push({
        entry,
        id_wpisu: key,
        entryHash: inventoryEntryHash(entry),
        decision: 'wymaga_sprawdzenia',
        product: '',
        quantity: 0,
        unit: 'szt',
        unitCost: 0,
        confidence: 0,
        reason: 'AI nie zwróciła decyzji dla tego wpisu.',
        movementType: '',
        canApply: false
      });
    }
  }
  return { createdAt: new Date().toISOString(), minConfidence, results };
}

export async function runInventoryRecognition() {
  setInventoryBusy(true, 'Przygotowuję wpisy do analizy...');
  try {
    await reloadEntries();
    const { candidates, skippedChecked, from, to } = getInventoryCandidates();
    if (!candidates.length) {
      const message = `Brak nowych lub zmienionych firmowych wpisów do analizy za okres ${from} — ${to}. Pominięte jako już sprawdzone: ${skippedChecked}.`;
      setInventoryStatus(message, 'ready');
      showMessage(message);
      renderInventory();
      return;
    }
    // 3.0: wpisy z wybraną pozycją magazynu nie idą do AI – ruch jest gotowy od razu.
    const items = getInventoryItems();
    const linked = candidates.map(entry => linkedInventoryDecision(entry, items)).filter(Boolean);
    const linkedKeys = new Set(linked.map(item => item.id_wpisu));
    const forAi = candidates.filter(entry => !linkedKeys.has(inventoryEntryKey(entry)));
    let pending;
    if (forAi.length) {
      setInventoryStatus(`Trwa analiza AI: wysyłam ${forAi.length} wpisów z okresu ${from} — ${to}${linked.length ? ` (${linked.length} z wybraną pozycją magazynu bez AI)` : ''}. Nie zamykaj programu.`, 'working');
      showMessage(`Wysyłam do AI ${forAi.length} wpisów z okresu ${from} — ${to}...`);
      const aiPayload = await callInventoryAi(forAi);
      setInventoryStatus('AI zwróciła wynik. Przygotowuję podsumowanie i ruchy magazynowe...', 'working');
      pending = buildPendingInventoryAnalysis(aiPayload, forAi);
      pending.results = [...linked, ...pending.results];
    } else {
      pending = { createdAt: new Date().toISOString(), minConfidence: 1, results: linked };
    }
    saveInventoryPending(pending);
    const accepted = await showInventoryPendingPopup(pending, skippedChecked);
    if (!accepted) {
      const manualPending = forceInventoryPendingManualReview(pending);
      saveInventoryPending(manualPending);
      renderInventory();
      const cancelMessage = 'Analiza AI została wykonana. Nic nie zastosowano automatycznie — wszystkie pozycje zostają w panelu „Do ręcznego sprawdzenia”.';
      setInventoryStatus(cancelMessage, 'ready');
      showMessage(cancelMessage);
      return;
    }
    setInventoryStatus('Zapisuję zaakceptowane ruchy magazynowe...', 'working');
    const result = applyInventoryMovementsFromPending(pending);
    const finalMessage = `Magazyn zaktualizowany. Zastosowano automatycznie: ${result.applied}, do ręcznego sprawdzenia: ${result.pendingReview}, pominięte jako wcześniej sprawdzone: ${skippedChecked}.`;
    setInventoryStatus(finalMessage, 'ready');
    showMessage(finalMessage);
  } catch (error) {
    const message = error.message || 'Nie udało się rozpoznać magazynu.';
    setInventoryStatus(message, 'error');
    throw error;
  } finally {
    setInventoryBusy(false);
  }
}