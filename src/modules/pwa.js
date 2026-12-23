import { APP_VERSION, MAIN_INSTALL_KEY, VOICE_INSTALL_KEY } from './config.js?v=3.0-2312260933';
import { el } from './dom.js?v=3.0-2312260933';
import { state } from './state.js?v=3.0-2312260933';
import { reportError, showMessage } from './ui-common.js?v=3.0-2312260933';
import { isVoiceActionRequested } from './voice.js?v=3.0-2312260933';

export function isFileProtocol() {
  return window.location.protocol === 'file:';
}

// P5: stały adres service workera (bez numeru wersji), aktualizacje wykrywa przeglądarka.
export function registerServiceWorker() {
  if (isFileProtocol() || !('serviceWorker' in navigator)) return;
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Przeładowanie tylko po świadomym kliknięciu „Odśwież” (nie przy pierwszej instalacji).
    if (refreshing || !state.updateRequested) return;
    refreshing = true;
    window.location.reload();
  });
  navigator.serviceWorker.register('./service-worker.js', { scope: './', updateViaCache: 'none' })
    .then(registration => {
      watchForUpdates(registration);
      const checkForUpdate = () => registration.update().catch(error => reportError('pwa:update', error, { silent: true }));
      // Telefon potrafi trzymac stara wersje z pamieci service workera:
      // sprawdzamy aktualizacje przy starcie, powrocie do aplikacji i co minute.
      checkForUpdate();
      window.setInterval(checkForUpdate, 60000);
      window.addEventListener('focus', checkForUpdate);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
      });
    })
    .catch(error => {
      // Aplikacja działa także bez service workera, np. przy otwarciu pliku lokalnego.
      reportError('pwa:register', error, { silent: true });
    });
}

function watchForUpdates(registration) {
  if (registration.waiting && navigator.serviceWorker.controller) showUpdateBar(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdateBar(worker);
    });
  });
}

// P1: pasek „Jest nowa wersja – Odśwież”.
export function showUpdateBar(worker) {
  let bar = document.querySelector('#updateBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'updateBar';
    bar.className = 'update-bar';
    bar.setAttribute('role', 'status');
    const text = document.createElement('span');
    text.textContent = 'Jest nowa wersja';
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'updateBarButton';
    button.textContent = 'Odśwież';
    bar.append(text, button);
    document.body.appendChild(bar);
  }
  bar.classList.remove('hidden');
  bar.querySelector('button').onclick = () => {
    state.updateRequested = true;
    worker.postMessage({ type: 'SKIP_WAITING' });
  };
}

function isStandaloneDisplay() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function isMainInstallRemembered() {
  try { return localStorage.getItem(MAIN_INSTALL_KEY) === '1'; } catch (_) { return false; }
}

function isVoiceInstallRemembered() {
  try { return localStorage.getItem(VOICE_INSTALL_KEY) === '1'; } catch (_) { return false; }
}

function rememberInstallState(target = null) {
  const resolvedTarget = target || state.activeInstallTarget || (isVoiceActionRequested() ? 'voice' : 'main');
  try {
    if (resolvedTarget === 'voice') localStorage.setItem(VOICE_INSTALL_KEY, '1');
    else localStorage.setItem(MAIN_INSTALL_KEY, '1');
  } catch (error) { reportError('pwa:rememberInstallState', error, { silent: true }); }
}

function hideInstallButtons() {
  el.installButton?.classList.add('hidden');
  el.installVoiceButton?.classList.add('hidden');
  el.voiceInstallNowButton?.classList.add('hidden');
}

function setInstallStatus(message) {
  if (el.installStatus) el.installStatus.textContent = message;
}

function hideInstalledTargetButton(target = null) {
  const resolvedTarget = target || state.activeInstallTarget || (isVoiceActionRequested() ? 'voice' : 'main');
  if (resolvedTarget === 'voice') {
    el.installVoiceButton?.classList.add('hidden');
    el.voiceInstallNowButton?.classList.add('hidden');
  } else {
    el.installButton?.classList.add('hidden');
  }
}

function refreshInstallButtons() {
  hideInstallButtons();
  if (isFileProtocol()) {
    setInstallStatus('Instalacja działa po uruchomieniu programu przez HTTPS albo serwer lokalny.');
    return;
  }

  if (isVoiceActionRequested()) {
    if (isStandaloneDisplay()) {
      rememberInstallState('voice');
      setInstallStatus('Skrót mikrofonu jest uruchomiony jako zainstalowana aplikacja.');
    } else if (state.deferredInstallPrompt) {
      el.voiceInstallNowButton?.classList.remove('hidden');
      setInstallStatus('Możesz zainstalować osobny skrót mikrofonu.');
    } else {
      setInstallStatus('Przeglądarka nie udostępnia teraz automatycznej instalacji mikrofonu.');
    }
    return;
  }

  if (isStandaloneDisplay()) {
    rememberInstallState('main');
    setInstallStatus('Portfel PRO jest uruchomiony jako zainstalowana aplikacja.');
  } else if (state.deferredInstallPrompt) {
    // Przycisk pokazujemy wyłącznie wtedy, gdy przeglądarka potwierdziła, że
    // bieżąca aplikacja jest instalowalna i nie jest już zainstalowana.
    el.installButton?.classList.remove('hidden');
    setInstallStatus('Portfel PRO można zainstalować na tym urządzeniu.');
  } else if (isMainInstallRemembered()) {
    setInstallStatus('Portfel PRO został już zainstalowany na tym urządzeniu.');
  } else {
    setInstallStatus('Przeglądarka nie proponuje instalacji aplikacji — może być już zainstalowana albo instalacja nie jest dostępna.');
  }

  // Mikrofon jest oddzielną aplikacją PWA z własnym manifestem i ikoną.
  if (!isVoiceInstallRemembered()) {
    el.installVoiceButton?.classList.remove('hidden');
  }
}

function showInstallUnavailableMessage() {
  if (isVoiceActionRequested()) {
    showMessage('Chrome nie udostępnił automatycznego okna instalacji mikrofonu. Użyj menu Chrome → Dodaj do ekranu głównego / Zainstaluj aplikację, będąc na tym ekranie mikrofonu.', 'error');
    return;
  }
  showMessage('Chrome nie udostępnił teraz automatycznego okna instalacji. Użyj menu Chrome → Dodaj do ekranu głównego / Zainstaluj aplikację. Jeśli widzisz „Otwórz aplikację”, program jest już zainstalowany.', 'error');
}

async function runInstallPrompt(target = null) {
  state.activeInstallTarget = target || (isVoiceActionRequested() ? 'voice' : 'main');

  if (!state.deferredInstallPrompt) {
    showInstallUnavailableMessage();
    refreshInstallButtons();
    return;
  }

  const promptEvent = state.deferredInstallPrompt;
  state.deferredInstallPrompt = null;
  promptEvent.prompt();
  const choice = await promptEvent.userChoice;

  if (choice?.outcome === 'accepted') {
    rememberInstallState(state.activeInstallTarget);
    hideInstalledTargetButton(state.activeInstallTarget);
    showMessage(state.activeInstallTarget === 'voice' ? 'Skrót mikrofonu został zainstalowany.' : 'Program został zainstalowany.');
    state.activeInstallTarget = null;
    setTimeout(refreshInstallButtons, 300);
  } else {
    state.activeInstallTarget = null;
    refreshInstallButtons();
  }
}

function openVoiceInstallPage() {
  const url = new URL('./index.html', window.location.href);
  url.searchParams.set('action', 'voice');
  url.searchParams.set('install', 'voice');
  url.searchParams.set('v', `${APP_VERSION}-${Date.now()}`);
  window.location.href = url.toString();
}

export function setupInstallPrompt() {
  hideInstallButtons();

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    state.deferredInstallPrompt = event;
    try {
      localStorage.removeItem(isVoiceActionRequested() ? VOICE_INSTALL_KEY : MAIN_INSTALL_KEY);
    } catch (error) { reportError('pwa:linia 151', error, { silent: true }); }
    refreshInstallButtons();
  });

  window.addEventListener('appinstalled', () => {
    const installedTarget = state.activeInstallTarget || (isVoiceActionRequested() ? 'voice' : 'main');
    rememberInstallState(installedTarget);
    state.deferredInstallPrompt = null;
    hideInstalledTargetButton(installedTarget);
    showMessage(installedTarget === 'voice' ? 'Skrót mikrofonu został zainstalowany.' : 'Program został zainstalowany.');
    state.activeInstallTarget = null;
    setTimeout(refreshInstallButtons, 300);
  });

  window.matchMedia?.('(display-mode: standalone)')?.addEventListener?.('change', refreshInstallButtons);
  refreshInstallButtons();

  el.installButton?.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    runInstallPrompt('main').catch(error => showMessage(error.message || 'Nie udało się uruchomić instalacji.', 'error'));
  });

  el.installVoiceButton?.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    openVoiceInstallPage();
  });

  el.voiceInstallNowButton?.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    runInstallPrompt('voice').catch(error => showMessage(error.message || 'Nie udało się uruchomić instalacji mikrofonu.', 'error'));
  });
}