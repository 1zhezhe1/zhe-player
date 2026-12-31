// Каналы из channels.json: {name, group, logo, streams}. В streams — ссылка строкой или {label, url}.
(function () {
  var root = typeof window === 'object' && window ? window : global;
  var ZP = root.ZP = root.ZP || {};

  ZP.readChannels = function (list) {
    return (Array.isArray(list) ? list : []).filter(function (c) { return c && c.name; }).map(function (c) {
      var variants = (c.streams || []).map(function (s, n) {
        var v = typeof s === 'string' ? {url: s} : s;
        return {url: v && v.url, label: (v && v.label) || 'вариант ' + (n + 1)};
      }).filter(function (v) { return /^https?:\/\//.test(v.url || ''); });
      return {name: c.name, group: c.group || 'Разное', logo: c.logo || '', variants: variants};
    });
  };

  if (typeof module === 'object') module.exports = ZP;
})();
