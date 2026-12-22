// Ustawienia wyglądu przed pierwszym renderowaniem (S1: bez skryptów inline).
// Plik jest ładowany na początku <body>, dlatego ma już dostęp do document.body.
(function () {
  var scales = { small: 0.9, normal: 1, large: 1.15, xlarge: 1.3 };
  var size = 'normal';
  var theme = 'classic';
  try {
    size = localStorage.getItem('portfel-pro-font-size-v1') || 'normal';
    theme = localStorage.getItem('bilans-pwa-theme') || 'classic';
  } catch (error) {
    // Brak dostępu do localStorage (tryb prywatny) – zostają wartości domyślne.
    size = 'normal';
  }
  if (!scales[size]) size = 'normal';
  var root = document.documentElement;
  root.dataset.fontSize = size;
  root.style.setProperty('--font-scale', String(scales[size]));
  if (document.body) document.body.dataset.theme = theme;

  // P4: manifest jest stałym <link>; dla skrótu mikrofonu podmieniamy tylko adres.
  var manifest = document.getElementById('appManifest');
  if (manifest && new URLSearchParams(location.search).get('action') === 'voice') {
    manifest.setAttribute('href', manifest.getAttribute('href').replace('manifest.webmanifest', 'manifest-voice.webmanifest'));
  }

  document.addEventListener('DOMContentLoaded', function () {
    var label = document.getElementById('todayLabel');
    if (!label) return;
    var now = new Date();
    label.textContent = 'Dzisiaj: ' + now.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })
      + ' (' + now.toLocaleDateString('pl-PL', { weekday: 'long' }) + ')';
  });
})();
