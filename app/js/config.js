(function () {
  var ZP = window.ZP;
  // На телевизоре приложение открыто из пакета, поэтому адаптеры берутся с GitHub Pages.
  // ACCOUNT заменяется на имя аккаунта перед сборкой (docs/install.md).
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  ZP.BASE_URL = local ? '../' : 'https://1zhezhe1.github.io/zhe-player/';
  ZP.ADAPTERS_URL = ZP.BASE_URL + 'adapters/';
})();
