// softboxdorama.com: списки и карточки из страниц сайта, серии из его плейлиста (VK, OK, Mail.ru) или плеера Kodik.
// Поиска нет: robots.txt его закрывает. Плеер vibix привязан к самому сайту, из приложения не открывается.
(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;
  var SITE = 'https://softboxdorama.com';
  var SECTIONS = {doramy: 'doramy', film: 'filmy'};
  var HOSTS = [[/(^|\.)vk\.com$|(^|\.)vkvideo\.ru$/, 'vk', 'VK'], [/(^|\.)ok\.ru$/, 'ok', 'OK'], [/(^|\.)mail\.ru$/, 'mail', 'Mail.ru'], [/kodik/, 'kodik', 'Kodik']];

  var COUNTRIES = ['Южная Корея', 'Китай', 'Япония', 'Таиланд', 'Тайвань', 'Гонконг', 'Филиппины', 'Вьетнам', 'Индонезия', 'Индия', 'Турция'];
  function country(parts) { return parts.filter(function (p) { return COUNTRIES.indexOf(p) !== -1; })[0] || ''; }

  function decode(s) {
    return String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&laquo;/g, '«').replace(/&raquo;/g, '»')
      .replace(/&nbsp;/g, ' ').replace(/&hellip;/g, '…').replace(/&mdash;/g, '—');
  }
  function text(s) { return decode(String(s || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); }
  function first(s, re) { var m = re.exec(s); return m ? m[1] : ''; }
  function full(url) { return !url ? '' : url.charAt(0) === '/' ? SITE + url : url; }
  // «시그널 / Signal: Part 2» — латинское название идёт последним
  function names(s) { return text(s).split(/\s[|\/]\s/).filter(Boolean); }
  function words(s) { return text(s).toLowerCase().split(/[,\/]/).map(function (g) { return g.trim(); }).filter(Boolean); }
  function item(o) {
    var original = o.names || [];
    var out = Object.assign({originalTitle: original[original.length - 1] || '', altTitles: original, poster: '', year: null, type: '', description: '', genres: [], rating: null, votes: 0, seriesLabel: ''}, o);
    delete out.names;
    return out;
  }

  function list(html) {
    return (html.match(/<article class="moviebox[\s\S]*?<\/article>/g) || []).map(function (b) {
      var id = first(b, /href="https?:\/\/softboxdorama\.com\/(\d+-[^"\/]+)\.html"/), title = text(first(b, /<h2[^>]*>([\s\S]*?)<\/h2>/));
      if (!id || !title) return null;
      // «Дорама / Онгоинг / 2026 / драма / комедия / Южная Корея / SBS»: жанры — слова со строчной буквы
      var meta = text(first(b, /<span class="genre[^"]*">([\s\S]*?)<\/span>/)).split(' / ');
      var film = meta[0] === 'Фильм', rating = parseFloat(first(b, /fa-star[^>]*><\/i>\s*<span[^>]*>([\d.]+)</));
      return item({
        id: id, title: title, names: names(first(b, /<div class="original-title[^"]*">([\s\S]*?)<\/div>/)),
        poster: full(first(b, /data-src="([^"]+)"/)), type: film ? 'фильм' : 'сериал', category: film ? 'film' : 'doramy',
        year: parseInt(meta.filter(function (m) { return /^(19|20)\d\d$/.test(m); })[0], 10) || null,
        country: country(meta), genres: meta.filter(function (m) { return /^[а-яё]/.test(m); }), rating: rating || null,
        seriesLabel: text(first(b, /badge-danger[^"]*">([\s\S]*?)<\/span>/))
      });
    }).filter(Boolean);
  }

  function parseDetails(html, id) {
    var field = function (prop) { return text(first(html, new RegExp('itemprop="' + prop + '"[^>]*>([\\s\\S]*?)<\\/'))); };
    var film = /<span class="badge badge-warning">\s*Фильм/.test(html), width = parseInt(first(html, /class="current-rating" style="width:(\d+)%/), 10);
    var description = text(first(html, /itemprop="description">([\s\S]*?)(?:<!--|<div|<\/div>)/));
    return item({
      id: id, title: text(first(html, /<h1[^>]*>([\s\S]*?)<\/h1>/)), names: names(first(html, /<div class="original-title[^"]*">([\s\S]*?)<\/div>/)),
      poster: full(first(html, /property="og:image" content="([^"]+)"/)), category: film ? 'film' : 'doramy', type: film ? 'фильм' : 'сериал',
      year: parseInt(field('copyrightYear'), 10) || null, country: country(field('countryOfOrigin').split(/\s*[,\/]\s*/)), genres: words(field('genre')), description: description, rating: width ? width / 20 : null
    });
  }

  function player(src) {
    var url = decode(decode(src));
    if (url.indexOf('//') === 0) url = 'https:' + url;
    var host = first(url, /^https?:\/\/([^\/?#]+)/i).toLowerCase();
    var known = HOSTS.filter(function (h) { return h[0].test(host); })[0];
    return known ? {id: known[1], name: known[2], embedUrl: url.replace(/^http:/, 'https:'), streams: null} : null;
  }
  function episode(n, name, voices) {
    return {id: n === null ? 'all' : String(n), season: null, number: n, name: name, preview: '', thumbnails: '', skip: {opening: null, ending: null}, voices: voices};
  }
  // несколько записей одной серии — это разные плееры
  function playlist(response) {
    var byName = {}, order = [], re = /<li [^>]*data-file="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g, m;
    while ((m = re.exec(response || ''))) {
      var voice = player(m[1]), name = text(m[2]);
      if (!voice) continue;
      var e = byName[name];
      if (!e) {
        var n = parseInt(name, 10);
        e = byName[name] = episode(isNaN(n) ? null : n, name, []);
        if (e.number === null) e.id = name;
        order.push(e);
      }
      if (!e.voices.some(function (v) { return v.id === voice.id; })) e.voices.push(voice);
    }
    return order.sort(function (a, b) { return a.number === null || b.number === null ? 0 : a.number - b.number; });
  }
  function kodik(html) {
    var voice = player(first(html, /<iframe[^>]+src="([^"]*kodik[^"]*)"/));
    return voice ? [episode(null, 'Выбор серий в плеере', [voice])] : [];
  }

  function page(id) {
    if (!/^\d+-[^\/?#]+$/.test(id)) return Promise.reject(new Error('Неверный id'));
    return ZP.http.getText(SITE + '/' + id + '.html');
  }

  ZP.register({
    id: 'softbox', name: 'SoftBox', icon: '', apiVersion: 1, categories: ['doramy', 'film'], fullCatalog: false,
    latest: function (n, category) {
      var section = SECTIONS[category] || SECTIONS.doramy;
      return ZP.http.getText(SITE + '/' + section + '/' + (n > 1 ? 'page/' + n + '/' : '')).then(function (html) {
        return {items: list(html), hasMore: html.indexOf('/' + section + '/page/' + (n + 1) + '/') !== -1 || html.indexOf('/page/' + (n + 1) + '/') !== -1};
      });
    },
    search: function () { return Promise.resolve([]); },
    details: function (id) { return page(id).then(function (html) { return parseDetails(html, id); }); },
    episodes: function (id) {
      return page(id).then(function (html) {
        // только плеер vibix, привязанный к сайту: говорим об этом, а не «нет серий»
        var closed = function (found) {
          if (found.length || html.indexOf('vibixpl') === -1) return found;
          var e = new Error('плеер привязан к сайту'); e.code = 'PLAYER'; throw e;
        };
        if (html.indexOf('playlists-ajax') === -1) return closed(kodik(html));
        return ZP.http.getJSON(SITE + '/engine/ajax/playlists.php?news_id=' + parseInt(id, 10) + '&xfield=playlist').then(function (r) {
          var found = playlist(r && r.response);
          return closed(found.length ? found : kodik(html));
        });
      });
    }
  });
})();
