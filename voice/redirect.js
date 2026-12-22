// Przekierowanie skrótu mikrofonu do głównej aplikacji (S1: bez skryptu inline).
(function () {
  var script = document.currentScript;
  var version = script ? script.getAttribute('data-version') : '';
  var target = new URL('../index.html', window.location.href);
  target.searchParams.set('action', 'voice');
  if (version) target.searchParams.set('v', version);
  if (new URLSearchParams(window.location.search).get('install') === 'voice') {
    target.searchParams.set('install', 'voice');
  }
  window.location.replace(target.toString());
})();
