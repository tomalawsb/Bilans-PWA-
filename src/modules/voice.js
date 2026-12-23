import { formatScope } from './config.js?v=3.0-2312260933';
import { el } from './dom.js?v=3.0-2312260933';
import { formatMoney } from './money.js?v=3.0-2312260933';
import { handleAddParsedEntries, handleParseText, renderParsePreview } from './parse-preview.js?v=3.0-2312260933';
import { isFileProtocol } from './pwa.js?v=3.0-2312260933';
import { state } from './state.js?v=3.0-2312260933';
import { escapeHtml, reportError, showMessage } from './ui-common.js?v=3.0-2312260933';

function getSpeechRecognitionConstructor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function isVoiceActionRequested() {
  const url = new URL(window.location.href);
  const path = url.pathname.replace(/\/+$/, '');
  return url.searchParams.get('action') === 'voice' || path.endsWith('/voice') || path.endsWith('/voice/index.html');
}

export function setVoiceButtonsState(recording = false) {
  state.voiceIsRecording = recording;
  if (el.voiceRecordButton) {
    el.voiceRecordButton.disabled = recording;
    el.voiceRecordButton.setAttribute('aria-pressed', recording ? 'true' : 'false');
    el.voiceRecordButton.classList.toggle('recording', recording);
  }
  if (el.voiceStopButton) el.voiceStopButton.disabled = !recording;
  const hasText = Boolean((el.voiceText?.value || '').trim());
  if (el.voiceParseButton) el.voiceParseButton.disabled = recording || state.parseSaveInProgress || !hasText;
  if (el.voiceSaveButton) el.voiceSaveButton.disabled = recording || state.parseSaveInProgress || !state.parsedDrafts.length;
}

export function setVoiceStatus(text, type = '') {
  if (!el.voiceStatus) return;
  el.voiceStatus.textContent = text;
  el.voiceStatus.classList.toggle('error', type === 'error');
}

function updateVoiceTranscript() {
  if (!el.voiceText) return;
  const text = `${state.voiceFinalText}${state.voiceInterimText ? ' ' + state.voiceInterimText : ''}`.trim();
  el.voiceText.value = text;
  setVoiceButtonsState(state.voiceIsRecording);
}

export function openVoiceMode() {
  if (!el.voiceQuickPanel) return;
  document.body.classList.add('voice-mode');
  el.voiceQuickPanel.classList.remove('hidden');
  setVoiceStatus('Uruchamiam mikrofon...');
  setVoiceButtonsState(false);
  window.setTimeout(() => el.voiceRecordButton?.focus(), 50);
}

export function closeVoiceMode() {
  stopVoiceRecording();
  document.body.classList.remove('voice-mode');
  if (el.voiceQuickPanel) el.voiceQuickPanel.classList.add('hidden');
}

export function renderVoicePreview() {
  if (!el.voicePreview) return;
  if (!state.parsedDrafts.length) {
    el.voicePreview.innerHTML = '';
    return;
  }
  const rows = state.parsedDrafts.map(entry => `
    <div class="voice-preview-row">
      <strong>${escapeHtml(formatMoney(entry.amount))}</strong>
      <span>${escapeHtml(entry.entryType)} · ${escapeHtml(formatScope(entry.scope))} · ${escapeHtml(entry.category)}</span>
      <small>${escapeHtml(entry.description || '')}</small>
    </div>`).join('');
  el.voicePreview.innerHTML = `<div class="voice-preview-title">Podgląd rozpoznania</div>${rows}`;
}

export async function copyVoiceTextToParser() {
  if (state.parseSaveInProgress) throw new Error('Trwa zapisywanie poprzedniego wpisu.');
  const text = (el.voiceText?.value || '').trim();
  if (!text) throw new Error('Brak tekstu z mikrofonu do rozpoznania.');
  el.quickText.value = text;
  await handleParseText();
  renderVoicePreview();
  setVoiceButtonsState(false);
}

export function startVoiceRecording() {
  if (state.parseSaveInProgress) return;
  ++state.parseRequestId;
  const SpeechRecognition = getSpeechRecognitionConstructor();
  if (!SpeechRecognition) {
    setVoiceStatus('Ta przeglądarka nie obsługuje rozpoznawania mowy. Użyj Chrome/Edge na Androidzie albo wpisz tekst ręcznie.', 'error');
    showMessage('Brak obsługi rozpoznawania mowy w tej przeglądarce.', 'error');
    return;
  }

  if (!window.isSecureContext && !isFileProtocol()) {
    setVoiceStatus('Mikrofon wymaga HTTPS albo uruchomienia lokalnego.', 'error');
    showMessage('Mikrofon w PWA wymaga HTTPS albo lokalnego uruchomienia.', 'error');
    return;
  }

  stopVoiceRecording();
  state.voiceFinalText = '';
  state.voiceInterimText = '';
  state.parsedDrafts = [];
  renderParsePreview();
  renderVoicePreview();
  if (el.voiceText) el.voiceText.value = '';

  const recognition = new SpeechRecognition();
  state.voiceRecognition = recognition;
  recognition.lang = 'pl-PL';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    setVoiceStatus('Nagrywanie... mów wyraźnie');
    setVoiceButtonsState(true);
  };

  recognition.onresult = event => {
    let interim = '';
    let finalText = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const part = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) finalText += part;
      else interim += part;
    }
    if (finalText) state.voiceFinalText = `${state.voiceFinalText} ${finalText}`.trim();
    state.voiceInterimText = interim.trim();
    updateVoiceTranscript();
  };

  recognition.onerror = event => {
    const message = event.error === 'not-allowed'
      ? 'Brak zgody na mikrofon. Nadaj uprawnienie w przeglądarce.'
      : `Błąd mikrofonu: ${event.error || 'nieznany'}.`;
    setVoiceStatus(message, 'error');
    showMessage(message, 'error');
    setVoiceButtonsState(false);
  };

  recognition.onend = async () => {
    state.voiceRecognition = null;
    state.voiceInterimText = '';
    updateVoiceTranscript();
    const text = (el.voiceText?.value || '').trim();
    if (text) {
      setVoiceStatus('Nagranie zakończone. Sprawdź tekst i zapisz wpisy.');
      try {
        await copyVoiceTextToParser();
        if (state.parsedDrafts.length) setVoiceStatus(`Rozpoznano ${state.parsedDrafts.length} wpis. Sprawdź i zapisz.`);
      } catch (error) {
        setVoiceStatus(error.message || 'Nie udało się rozpoznać tekstu.', 'error');
      }
    } else {
      setVoiceStatus('Nie rozpoznano tekstu. Spróbuj ponownie.', 'error');
    }
    setVoiceButtonsState(false);
  };

  try {
    recognition.start();
  } catch (error) {
    setVoiceStatus(error.message || 'Nie udało się uruchomić mikrofonu.', 'error');
    setVoiceButtonsState(false);
  }
}

export function stopVoiceRecording() {
  if (!state.voiceRecognition) {
    setVoiceButtonsState(false);
    return;
  }
  try { state.voiceRecognition.stop(); } catch (error) { reportError('voice:stopVoiceRecording', error, { silent: true }); }
  state.voiceRecognition = null;
  setVoiceButtonsState(false);
}

export async function saveVoiceParsedEntries() {
  if (state.parseSaveInProgress) return;
  if (!state.parsedDrafts.length) await copyVoiceTextToParser();
  const saved = await handleAddParsedEntries();
  if (!saved) return;
  if (el.voiceText) el.voiceText.value = '';
  state.parsedDrafts = [];
  renderParsePreview();
  renderVoicePreview();
  setVoiceStatus('Wpisy zapisane. Możesz dodać następny głosem.');
  setVoiceButtonsState(false);
}

export function setupVoiceMode() {
  if (!el.voiceQuickPanel) return;
  if (isVoiceActionRequested()) {
    openVoiceMode();
    const params = new URLSearchParams(window.location.search);
    if (params.get('install') === 'voice') {
      setVoiceStatus('Zainstaluj osobny skrót mikrofonu. Jeśli przycisk się nie pojawi, użyj menu Chrome → Zainstaluj aplikację.');
      return;
    }
    window.setTimeout(() => {
      if (!state.voiceIsRecording) startVoiceRecording();
    }, 350);
  }
}