(function () {
  var ZP = window.ZP;
  // На телевизоре приложение открыто из пакета, поэтому адаптеры берутся с GitHub Pages.
  // ACCOUNT заменяется на имя аккаунта перед сборкой (docs/install.md).
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  ZP.BASE_URL = local ? '../' : 'https://1zhezhe1.github.io/zhe-player/';
  ZP.ADAPTERS_URL = ZP.BASE_URL + 'adapters/';
  // браузер не пускает на чужие страницы (CORS): локально их отдаёт tools/devserver.py
  if (local) {
    var getText = ZP.http.getText;
    ZP.http.getText = function (url) { return getText(url.replace('https://animevost.org/', '/_site/animevost/').replace('https://softboxdorama.com/', '/_site/softbox/').replace('https://lostfilms.fun/', '/_site/lostfilms/')); };
    var getJSON = ZP.http.getJSON;
    ZP.http.getJSON = function (url) { return getJSON(url.replace('https://softboxdorama.com/', '/_site/softbox/')); };
  }
})();
