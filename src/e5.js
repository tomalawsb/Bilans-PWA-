// Optional same-origin companion API. No model or financial data goes to a cloud.
(() => {
  const key = 'bilans-e5-enabled-v1';
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname) && location.protocol === 'http:';
  let activeController = null;
  let generation = 0;
  const enabled = () => {
    try { return local && localStorage.getItem(key) !== 'false'; } catch (_) { return false; }
  };
  const status = text => {
    for (const id of ['e5Status', 'e5QuickStatus']) {
      const target = document.getElementById(id);
      if (target) target.textContent = text;
    }
  };
  const cancel = () => {
    ++generation;
    if (activeController) {
      activeController.abort();
      status('E5: przerwano podpowiedzi po zmianie podglądu. Możesz je ponowić.');
    }
    activeController = null;
  };
  async function suggest(queries, examples) {
    cancel();
    if (!enabled()) return [];
    if (!examples.length) { status('E5: zapisz lub popraw kilka wpisów, aby uzyskać podpowiedzi z historii.'); return []; }
    if (queries.length > 30) { status('E5: podpowiedzi obejmują maksymalnie 30 pozycji naraz.'); return []; }
    const request = generation;
    const controller = new AbortController();
    activeController = controller;
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      status('E5: szukam podobnych zatwierdzonych wpisów… Możesz dalej edytować i zapisywać.');
      const response = await fetch('/api/e5/status', { signal: controller.signal, cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error('Uruchom aplikację przez URUCHOM.cmd, aby korzystać z lokalnego E5.');
      const info = await response.json();
      if (!info.available || !info.token) throw new Error('Model E5 lub jego zależności są niedostępne. Parser działa normalnie.');
      const result = await fetch('/api/e5/suggest', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Bilans-Token': info.token },
        body: JSON.stringify({ queries, examples })
      });
      const payload = await result.json();
      if (!result.ok) throw new Error(payload.error || 'E5 jest chwilowo niedostępne.');
      if (request !== generation || !enabled()) return [];
      if (!Array.isArray(payload.suggestions) || payload.suggestions.length !== queries.length) throw new Error('Niepoprawna odpowiedź E5.');
      status('E5: porównano do 200 przykładów z korekt i wczytanej historii. Sugestie wymagają Twojego wyboru.');
      return payload.suggestions;
    } catch (error) {
      if (request === generation) status(error.name === 'AbortError'
        ? 'E5: przekroczono czas oczekiwania. Parser działa; możesz ponowić podpowiedzi.'
        : `E5: ${error.message}`);
      return [];
    } finally {
      clearTimeout(timer);
      if (request === generation) activeController = null;
    }
  }
  const retry = document.getElementById('e5RetryButton');
  if (retry) retry.hidden = !local;
  const toggle = document.getElementById('e5Enabled');
  if (toggle) {
    toggle.checked = enabled();
    toggle.disabled = !local;
    toggle.addEventListener('change', () => {
      cancel();
      try { localStorage.setItem(key, String(toggle.checked)); } catch (_) { toggle.checked = false; }
      status(toggle.checked ? 'E5 włączone. Podpowiedzi pojawią się po rozpoznaniu tekstu.' : 'Lokalne podpowiedzi E5 są wyłączone.');
    });
  }
  status(local ? 'E5: lokalne podpowiedzi kategorii i rodzaju po rozpoznaniu tekstu.'
    : 'E5 działa na komputerze po uruchomieniu przez URUCHOM.cmd. Tutaj dostępny jest zwykły parser.');
  window.BilansE5 = { suggest, enabled, cancel, status };
})();
