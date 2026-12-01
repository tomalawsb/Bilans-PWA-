// Regresje wyścigów kliknięć i asynchronicznego zapisu rozpoznanych pozycji.
// Uruchom: node tests/parse-race.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
function extract(start, end) {
  const a = src.indexOf(start), b = src.indexOf(end, a);
  assert(a >= 0 && b > a, `Nie znaleziono fragmentu ${start}`);
  return src.slice(a, b);
}
const saveLogic = extract('function setParsedSaveButtonsState(enabled) {', 'function renderParsePreview() {')
  + '\n' + extract('async function handleAddParsedEntries(selectedIndex = null) {', '\nfunction escapeHtml(value) {');
const actualClickHandler = extract("  el.parsePreview.addEventListener('click', event => {", "  if (el.cacheResetButton) el.cacheResetButton.addEventListener",);

function makeTest(draftNames) {
  const saved = [], pending = [], messages = [];
  let click = null, rendered = 0;
  const newControl = () => ({ disabled: false, classList: { toggle() {} }, textContent: '' });
  const parsePreview = {
    controls: [newControl(),newControl()],
    setAttribute(key,value) { this[key] = value; },
    querySelectorAll() { return this.controls; },
    addEventListener(type, cb) { if(type === 'click') click = cb; }
  };
  const el = {
    parsePreview, quickText: { value: 'wpis testowy', disabled: false, focus() {} },
    parseButton: newControl(), addParsedButton: newControl(),
    addParsedBottomButton: newControl(), parseBottomActions: { classList: { toggle() {} } },
    voiceText: { value: '' }, voiceParseButton: newControl(), voiceSaveButton: newControl()
  };
  const ctx = {
    el, parseSaveInProgress: false, parsedDrafts: draftNames.map(description => ({
      description, entryDate:'2026-10-20', amount:42, entryType:'wydatek', scope:'domowe',
      category:'Dom', paymentMethod:'gotówka'
    })),
    parseRequestId: 7, voiceIsRecording: false,
    setVoiceButtonsState: () => { el.voiceSaveButton.disabled = ctx.parseSaveInProgress || !ctx.parsedDrafts.length; },
    collectParsedDraftsFromPreview: () => {},
    ensureDatabaseReady: async () => ({}),
    learnFromParsedEntries: async () => 0,
    stripLocalId: entry => ({...entry}),
    makeSyncId: () => `sync-${pending.length}`,
    getDeviceId: () => 'test',
    addManyEntries: entries => new Promise((resolve,reject) => pending.push({ entries, resolve: () => {
      saved.push(...entries.map(x=>({...x}))); resolve();
    }, reject })),
    renderParsePreview: () => { rendered++;
      parsePreview.controls = [newControl(), newControl()];
      ctx.setParsedSaveButtonsState(!!ctx.parsedDrafts.length);
      if (ctx.parseSaveInProgress) ctx.setParsedSaveInProgress(true);
    },
    renderVoicePreview: () => {},
    reloadEntries: async () => {},
    showMessage: (text,type) => messages.push({text,type}),
    scheduleDropboxAutoSync: () => {},
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(saveLogic + '\n' + actualClickHandler + '\n' +
    'globalThis.handleAddParsedEntries=handleAddParsedEntries;globalThis.setParsedSaveButtonsState=setParsedSaveButtonsState;globalThis.setParsedSaveInProgress=setParsedSaveInProgress;', ctx);
  assert.equal(typeof click, 'function');
  function clickAction(index,action) {
    const card={dataset:{parseIndex:String(index)}};
    const button={disabled:false,dataset:{parseAction:action},closest:selector=>selector==='[data-parse-index]'?card:null};
    click({ target: { closest: selector => selector === '[data-parse-action]'?button:null } });
  }
  const next = () => new Promise(resolve=>setImmediate(resolve));
  async function awaitPending(n=1) {
    for (let i=0;i<20 && pending.length<n;i++) await next();
    assert.equal(pending.length,n, `Oczekiwano ${n} operacji bazy, jest ${pending.length}`);
  }
  return {ctx,el,saved,pending,messages,clickAction,awaitPending,next,get rendered(){return rendered;}};
}

// 1. Dwa błyskawiczne zatwierdzenia różnych kart: drugi klik nie startuje podczas zapisu.
{
  const t=makeTest(['Apteka','Paliwo']);
  t.clickAction(0,'approve');t.clickAction(1,'approve');
  assert.equal(t.ctx.parseSaveInProgress,true);
  assert.equal(t.el.parsePreview['aria-busy'],'true');
  assert.equal(t.el.parsePreview.controls.every(x=>x.disabled),true);
  assert.equal(t.el.addParsedButton.disabled,true);
  await t.awaitPending(); assert.equal(t.pending.length,1);
  t.pending[0].resolve(); await t.next(); await t.next();
  assert.equal(t.ctx.parseSaveInProgress,false);
  assert.equal(t.ctx.parsedDrafts.length,1);
  assert.equal(t.ctx.parsedDrafts[0].description,'Paliwo');
  assert.deepEqual(t.saved.map(x=>x.description),['Apteka']);
  t.clickAction(0,'approve'); await t.awaitPending(2);
  t.pending[1].resolve(); await t.next();await t.next();
  assert.deepEqual(t.saved.map(x=>x.description),['Apteka','Paliwo']);
  assert.equal(t.ctx.parsedDrafts.length,0);
  console.log('OK: dwa szybkie zatwierdzenia bez duplikatów i pomylenia indeksów');
}
// 2. Zatwierdź + Odrzuć bez czekania: odrzucenie musi być zablokowane.
{
  const t=makeTest(['Dom']);
  t.clickAction(0,'approve');t.clickAction(0,'discard');
  await t.awaitPending();
  assert.equal(t.ctx.parsedDrafts.length,1);
  assert.equal(t.messages.some(x=>x.text.includes('Odrzucono')),false);
  t.pending[0].resolve();await t.next();await t.next();
  assert.equal(t.ctx.parsedDrafts.length,0);
  assert.deepEqual(t.saved.map(x=>x.description),['Dom']);
  assert.equal(t.messages.some(x=>x.text.includes('Odrzucono')),false);
  console.log('OK: odrzucenie nie usuwa pozycji w trakcie zatwierdzania');
}
// 3. Błąd bazy: odblokuj formularz i pozwól bezpiecznie ponowić zapis.
{
  const t=makeTest(['Zdrowie']);
  t.clickAction(0,'approve');await t.awaitPending();
  t.pending[0].reject(new Error('Błąd zapisu'));
  await t.next();await t.next();
  assert.equal(t.ctx.parseSaveInProgress,false);
  assert.equal(t.el.parsePreview['aria-busy'],'false');
  assert.equal(t.ctx.parsedDrafts.length,1);
  assert.equal(t.saved.length,0);
  assert.equal(t.el.parsePreview.controls.some(x=>x.disabled),false);
  t.clickAction(0,'approve');await t.awaitPending(2);
  t.pending[1].resolve();await t.next();await t.next();
  assert.equal(t.saved.length,1);
  assert.equal(t.ctx.parsedDrafts.length,0);
  console.log('OK: po błędzie bazy ponowna próba zapisuje tylko raz');
}
// 4. Zbiorczy zapis kontra indywidualny oraz odrzucenie.
{
  const t=makeTest(['Dino','Sklep']);
  const batch=t.ctx.handleAddParsedEntries();
  t.clickAction(1,'approve');t.clickAction(0,'discard');
  await t.awaitPending();assert.equal(t.pending.length,1);
  t.pending[0].resolve();
  assert.equal(await batch,true);
  assert.deepEqual(t.saved.map(x=>x.description),['Dino','Sklep']);
  assert.equal(t.ctx.parsedDrafts.length,0);
  console.log('OK: zapis zbiorczy nie koliduje z kliknięciami kart');
}
// 5. Bez oczekujących pozycji nie wywołuj bazy.
{
  const t=makeTest([]);
  assert.equal(await t.ctx.handleAddParsedEntries(),false);
  assert.equal(t.pending.length,0);
  console.log('OK: brak wpisów nie otwiera transakcji');
}
// 6. Failed financial save must not teach E5/learning rules.
{
  const t=makeTest(['Nowa korekta']); let learned=0;
  t.ctx.learnFromParsedEntries=async()=>{ learned++; return 1; };
  const result=t.ctx.handleAddParsedEntries();
  await t.awaitPending(); assert.equal(learned,0);
  t.pending[0].reject(new Error('Błąd bazy'));
  await assert.rejects(result,/Błąd bazy/);
  assert.equal(learned,0);
  console.log('OK: nieudany zapis nie uczy programu');
}
// 7. A failed learning update after a successful save must not cause duplicates.
{
  const t=makeTest(['Zapis udany']);
  t.ctx.learnFromParsedEntries=async()=>{ throw new Error('test: błąd nauki'); };
  t.ctx.console={ ...console, error() {} };
  const result=t.ctx.handleAddParsedEntries();
  await t.awaitPending(); t.pending[0].resolve();
  assert.equal(await result,true);
  assert.equal(t.saved.length,1);
  assert.equal(t.ctx.parsedDrafts.length,0);
  assert.equal(await t.ctx.handleAddParsedEntries(),false);
  console.log('OK: błąd nauki nie zmienia udanego zapisu w ponowny zapis');
}
console.log('Wynik: 7/7 testów wyścigów i nauki po zapisie OK');
