// Каналы из channels.json: {name, group, logo, streams}. В streams — ссылка строкой или {label, url}.
(function () {
  var root = typeof window === 'object' && window ? window : global;
  var ZP = root.ZP = root.ZP || {};

  ZP.readChannels = function (list) {
    return (Array.isArray(list) ? list : []).filter(function (c) { return c && c.name; }).map(function (c) {
      var variants = (c.streams || []).map(function (s, n) {
        var v = typeof s === 'string' ? {url: s} : s;
        // страница видео OK — это не поток: открываем её встроенный плеер
        var ok = String((v && v.url) || '').match(/^https?:\/\/(?:www\.)?ok\.ru\/(?:video|live)\/(\d+)/);
        return {url: ok ? 'https://ok.ru/videoembed/' + ok[1] + '?autoplay=1' : v && v.url, embed: !!ok, label: (v && v.label) || 'вариант ' + (n + 1)};
      }).filter(function (v) { return /^https?:\/\//.test(v.url || ''); });
      return {name: c.name, group: c.group || 'Разное', logo: c.logo || '', variants: variants};
    });
  };

  if (typeof module === 'object') module.exports = ZP;
})();
