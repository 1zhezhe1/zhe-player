// части франшизы (сезоны, фильмы, ОВА) и время до следующей серии — общее для всех разделов
(function () {
  var root = typeof window === 'object' && window ? window : global;
  var ZP = root.ZP = root.ZP || {};
  var MARK = /сезон|season|фильм|movie|(^|[\s(])(ова|ova|ona)([\s\-\d)]|$)|спе?шл|спэшл|special|спецвыпуск|пайлот|пилот|часть|эпизод/i;
  var ORD = {'первый': 1, 'второй': 2, 'третий': 3, 'четвертый': 4, 'пятый': 5, 'шестой': 6, 'седьмой': 7, 'восьмой': 8, 'девятый': 9, 'десятый': 10};

  function plain(title) { return String(title || '').replace(/ё/gi, 'е').replace(/\s+/g, ' ').trim(); }

  // название без «(второй сезон)», «ОВА-1», «2 сезон», номера части и подзаголовка после «:»
  // ponytail: по названию; нестандартные франшизы дадут лишние или пропущенные части — тогда нужен список связей от источника
  ZP.franchiseBase = function (title) {
    var t = plain(title).replace(/\s*\([^)]*\)/g, function (m) { return MARK.test(m) ? '' : m; });
    t = t.split(':')[0];
    t = t.replace(/[\s.,-]+(\d+[\s-]*(й\s+)?сезон|сезон\s*\d+|(первый|второй|третий|четвертый|пятый)\s+сезон|season\s*\d+)$/i, '');
    t = t.replace(/\s+(ОВА|OVA|ONA)([\s\-]*\d*)$/i, '').replace(/\s+([2-9]|1\d|II|III|IV|V)$/, '');
    return t.trim();
  };
  var key = function (title) { return ZP.franchiseBase(title).toLowerCase(); };

  ZP.partLabel = function (item) {
    var title = plain(item.title), m;
    if ((m = title.match(/\(([^)]*?)\s*сезон[^)]*\)/i)) || (m = title.match(/(\d+)[\s-]*сезон$/i)) || (m = title.match(/сезон\s*(\d+)$/i))) {
      var word = m[1].trim().toLowerCase();
      return (ORD[word] || parseInt(word, 10) || word) + ' сезон';
    }
    if ((m = title.match(/\(фильм\s*([^)]*)\)/i))) return ('Фильм ' + (ORD[m[1].trim().toLowerCase()] || m[1])).trim();
    if ((m = title.match(/(?:^|[\s(])(?:ОВА|OVA)(?=[\s\-\d)]|$)[\s\-]*(\d*)/i))) return ('ОВА ' + m[1]).trim();
    var sub = title.split(':').slice(1).join(':').trim();
    if (sub) return sub;
    if (/фильм/i.test(item.type || '')) return 'Фильм';
    var number = title.match(/\s([2-9]|1\d|II|III|IV|V)$/), series = /^(anime|serial|doramy)$/.test(item.category || '');
    return (number ? number[1] : '1') + (series ? ' сезон' : ' часть');
  };

  // «Название 2» в одном источнике и «Название (второй сезон)» в другом — одна и та же часть
  function unite(parts) {
    var seen = {}, out = [];
    parts.forEach(function (p) {
      var k = ZP.partLabel(p) + '|' + p.year, same = seen[k];
      if (!same) { seen[k] = p; return out.push(p); }
      p.sources.forEach(function (s) { if (!same.sources.some(function (o) { return o.sourceId === s.sourceId; })) same.sources.push(s); });
    });
    return out;
  }

  // «2 сезон» для подписей: из серии или из названия; если сезон нигде не назван — пусто
  ZP.seasonOf = function (title, season) {
    if (season) return season + ' сезон';
    return /сезон/i.test(plain(title)) ? ZP.partLabel({title: title, category: 'anime'}) : '';
  };

  // подпись страницы серий: номера серий, а где их нет или сезоны смешаны — порядковые места
  ZP.pageLabel = function (eps, n, size) {
    var first = n * size, last = Math.min(first + size, eps.length) - 1, a = eps[first], b = eps[last];
    return a.number != null && b.number != null && a.season === b.season ? a.number + '–' + b.number : (first + 1) + '–' + (last + 1);
  };

  // ищет остальные части в тех же источниках; меньше двух — переключать нечего
  ZP.findFranchise = function (item, adapters) {
    var base = ZP.franchiseBase(item.title), wanted = base.toLowerCase();
    if (wanted.length < 3) return Promise.resolve([]);
    return Promise.all(adapters.map(function (a) {
      return a.search(base).then(function (found) {
        return {sourceId: a.id, items: found.filter(function (f) { return key(f.title) === wanted; })};
      }).catch(function () { return {sourceId: a.id, items: []}; });
    })).then(function (lists) {
      var parts = unite(ZP.mergeSources(lists, item.sourceId)).sort(function (a, b) { return (a.year || 9999) - (b.year || 9999) || a.title.localeCompare(b.title, 'ru'); });
      return parts.length > 1 ? parts : [];
    });
  };

  // «6 серия выйдет через 6 д 21 ч»; nextDateOnly — известен только день
  ZP.countdown = function (item, now) {
    if (!item.nextAt) return '';
    var date = new Date(now || Date.now()), name = item.nextNumber ? item.nextNumber + ' серия' : 'Следующая серия', left;
    if (item.nextDateOnly) {
      var days = Math.round((new Date(item.nextAt).setHours(0, 0, 0, 0) - date.setHours(0, 0, 0, 0)) / 86400000);
      if (days < 0) return '';
      left = days === 0 ? 'сегодня' : days === 1 ? 'завтра' : 'через ' + days + ' д';
    } else {
      var hours = Math.floor((item.nextAt - date.getTime()) / 3600000);
      if (hours < 0) return '';
      left = hours < 1 ? 'меньше чем через час' : 'через ' + (hours >= 24 ? Math.floor(hours / 24) + ' д ' : '') + (hours % 24) + ' ч';
    }
    return name + ' выйдет ' + left;
  };

  if (typeof module === 'object') module.exports = ZP;
})();
