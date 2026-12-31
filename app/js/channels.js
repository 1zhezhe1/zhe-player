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
        if (ch && attr('tvg-id')) ch.id = attr('tvg-id'); // по нему ищется телепрограмма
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
      // сдвиг пишут и «+2», и «(+2)»
      var shift = (ch.name.match(/(?:\(\s*\+(\d+)\s*\)| \+(\d+)\b)/) || []).slice(1).filter(Boolean)[0];
      var quality = (ch.name.match(/\((\d+[pi])\)/) || ch.name.match(/\b(4K|UHD|FHD|HD|SD)\b/) || [])[1] || '';
      var note = (ch.name.match(/\[[^\]]*\]/g) || []).join(' ');
      var name = ch.name.replace(/\[[^\]]*\]|\(\d+[pi]\)|\(\s*\+\d+\s*\)| \+\d+\b|\b(4K|UHD|FHD|HD|SD)\b/g, '').replace(/\s+/g, ' ').trim();
      var k = name.toLowerCase();
      var c = by.get(k) || by.set(k, {name: name, logo: ch.logo, group: ch.group, variants: []}).get(k);
      if (c.group === 'Undefined') c.group = ch.group;
      c.logo = c.logo || ch.logo;
      c.variants.push({id: ch.id, logo: ch.logo, url: ch.url, shift: +shift || 0, q: parseInt(quality, 10) || {'4K': 2160, UHD: 2160, FHD: 1080, HD: 720, SD: 576}[quality] || 0,
        label: [shift ? '+' + shift : '', quality, note].filter(Boolean).join(' ') || 'обычный'});
    });
    var result = [];
    by.forEach(function (c) {
      c.variants.sort(function (a, b) { return a.shift - b.shift || b.q - a.q; });
      var seen = {};
      c.variants.forEach(function (v) {
        seen[v.label] = (seen[v.label] || 0) + 1;
        if (seen[v.label] > 1) v.label += ' (' + seen[v.label] + ')';
      });
      // значок и программа — от основного эфира, а не от случайно первого в списке
      c.id = c.variants[0].id;
      c.logo = c.variants[0].logo || c.logo;
      result.push(c);
    });
    return result;
  };

  var plain = function (s) { return String(s || '').toLowerCase().replace(/ё/g, 'е'); };
  ZP.findChannels = function (list, query) {
    var q = plain(query).trim();
    return q ? list.filter(function (c) { return plain(c.name).indexOf(q) !== -1; }) : list;
  };

  // телепрограмма XMLTV. Файл на десятки мегабайт, поэтому без DOM и только ближайшие сутки.
  var ENTITIES = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"};
  var decode = function (s) {
    return s.replace(/&(#x?[0-9a-f]+|\w+);/gi, function (all, e) {
      if (e.charAt(0) !== '#') return ENTITIES[e] || all;
      return String.fromCodePoint(e.charAt(1) === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1));
    });
  };
  var time = function (s) {
    var m = String(s).match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*(?:([+-])(\d\d)(\d\d))?/);
    if (!m) return NaN;
    var shift = m[7] ? (m[7] === '-' ? -1 : 1) * (m[8] * 60 + +m[9]) * 60000 : 0;
    return Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6] || 0) - shift;
  };
  // порциями по 1000 передач, чтобы пульт не замирал → Promise с {id канала: [{start, stop, title}]}
  ZP.parseEPG = function (text, now) {
    var xml = String(text || ''), tag = '<programme ', guide = {}, at = xml.indexOf(tag);
    var add = function (part) {
      var head = part.slice(0, part.indexOf('>'));
      var attr = function (n) { var m = head.match(new RegExp(n + '="([^"]*)"')); return m ? m[1] : ''; };
      var start = time(attr('start')), stop = time(attr('stop'));
      if (!(stop > now && start < now + 86400000)) return;
      var title = part.match(/<title[^>]*>([^<]*)<\/title>/);
      var id = decode(attr('channel'));
      (guide[id] || (guide[id] = [])).push({start: start, stop: stop, title: title ? decode(title[1]).trim() : ''});
    };
    return new Promise(function (resolve) {
      (function step() {
        for (var n = 0; at !== -1 && n < 1000; n++) {
          var next = xml.indexOf(tag, at + tag.length);
          add(xml.slice(at + tag.length, next === -1 ? xml.length : next));
          at = next;
        }
        if (at !== -1) return setTimeout(step, 0);
        Object.keys(guide).forEach(function (k) { guide[k].sort(function (x, y) { return x.start - y.start; }); });
        resolve(guide);
      })();
    });
  };
  // → {now, next}; любое из двух может отсутствовать
  ZP.onAir = function (list, at) {
    var left = (list || []).filter(function (p) { return p.stop > at; });
    var cur = left[0] && left[0].start <= at ? left[0] : null;
    return {now: cur, next: left[cur ? 1 : 0] || null};
  };

  // те же правила, что и для фильмов (категория adult и закрытые теги из настроек),
  // плюс пометки 18+/XXX, которыми взрослые каналы отмечают в плейлистах
  ZP.isAdultChannel = function (c, isAdult) {
    var marked = /18\s*\+|xxx|adult|porn|порно|эрот|взросл|хентай/i.test(c.group + ' ' + c.name);
    return isAdult({category: marked ? 'adult' : '', genres: [c.group]});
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
