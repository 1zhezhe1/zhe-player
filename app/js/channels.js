(function () {
  var root = typeof window === 'object' && window ? window : global;
  var ZP = root.ZP = root.ZP || {};
  var HEADERS = /http-(referrer|user-agent)/; // чужие Referer и User-Agent не подделываем

  ZP.parseM3U = function (text) {
    var list = [], ch = null;
    String(text || '').split('\n').forEach(function (line) {
      var l = line.trim();
      if (l.indexOf('#EXTINF') === 0) {
        var attr = function (n) { var m = l.match(new RegExp(n + '="([^"]*)"')); return m ? m[1] : ''; };
        var comma = l.lastIndexOf('",');
        comma = comma === -1 ? l.indexOf(',') + 1 : comma + 2;
        ch = HEADERS.test(l) ? null : {name: l.slice(comma).trim(), logo: attr('tvg-logo'), group: attr('group-title').split(';')[0] || 'Undefined'};
      } else if (l.indexOf('#EXTVLCOPT') === 0 && HEADERS.test(l)) ch = null;
      else if (l && l.charAt(0) !== '#' && ch) {
        if (/^https?:\/\//.test(l)) list.push(Object.assign(ch, {url: l}));
        ch = null;
      }
    });
    return list;
  };

  // варианты одного канала различаются качеством (HD, 720p) и сдвигом времени (+4)
  ZP.groupChannels = function (list) {
    var by = new Map();
    list.forEach(function (ch) {
      var shift = (ch.name.match(/ \+(\d+)\b/) || [])[1];
      var quality = (ch.name.match(/\((\d+[pi])\)/) || ch.name.match(/\b(4K|FHD|HD|SD)\b/) || [])[1] || '';
      var note = (ch.name.match(/\[[^\]]*\]/g) || []).join(' ');
      var name = ch.name.replace(/\[[^\]]*\]|\(\d+[pi]\)| \+\d+\b|\b(4K|FHD|HD|SD)\b/g, '').replace(/\s+/g, ' ').trim();
      var k = name.toLowerCase();
      var c = by.get(k) || by.set(k, {name: name, logo: ch.logo, group: ch.group, variants: []}).get(k);
      if (c.group === 'Undefined') c.group = ch.group;
      c.logo = c.logo || ch.logo;
      c.variants.push({url: ch.url, shift: +shift || 0, q: parseInt(quality, 10) || {'4K': 2160, FHD: 1080, HD: 720, SD: 576}[quality] || 0,
        label: [shift ? '+' + shift : '', quality, note].filter(Boolean).join(' ') || 'вариант'});
    });
    var result = [];
    by.forEach(function (c) {
      c.variants.sort(function (a, b) { return a.shift - b.shift || b.q - a.q; });
      var seen = {};
      c.variants.forEach(function (v) {
        seen[v.label] = (seen[v.label] || 0) + 1;
        if (seen[v.label] > 1) v.label += ' (' + seen[v.label] + ')';
      });
      result.push(c);
    });
    return result;
  };

  // следующий вариант того же сдвига времени ниже качеством
  ZP.lowerVariant = function (channel, cur) {
    return channel.variants.slice(channel.variants.indexOf(cur) + 1).filter(function (v) { return v.shift === cur.shift; })[0] || null;
  };

  // плохая связь: одна буферизация дольше 10 секунд или три за минуту
  ZP.stallWatch = function (onWeak) {
    var timer = null, starts = [], waiting = false;
    var weak = function () { clearTimeout(timer); starts = []; onWeak(); };
    var watch = function (buffering) {
      if (buffering === waiting) return;
      waiting = buffering;
      clearTimeout(timer);
      if (!buffering) return;
      var now = Date.now();
      starts = starts.filter(function (t) { return now - t < 60000; }).concat(now);
      if (starts.length >= 3) return weak();
      timer = setTimeout(weak, 10000);
    };
    watch.stop = function () { clearTimeout(timer); };
    return watch;
  };

  if (typeof module === 'object') module.exports = ZP;
})();
