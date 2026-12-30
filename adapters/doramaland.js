// dorama.land: JSON-каталог и страницы сайта. Видео только в плеере сайта (iframe), ссылки на поток не извлекаются.
// Поиск — по своей копии каталога, раз в сутки: /search для роботов закрыт, а быстрый поиск отдаёт только
// первые совпадения (он нужен, пока копия качается).
(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;

  var SITE = 'https://dorama.land';
  var API = SITE + '/api/v2/';
  var LIMIT = 40; // больше API не отдаёт (ответ 422)
  var PARALLEL = 4;

  function fail(code, message) {
    var e = new Error(message || code);
    e.code = code;
    return e;
  }

  // ---------- сеть ----------
  function getText(url) {
    return ZP.http.getText(url).then(function (text) {
      if (/<title>\s*Just a moment|_cf_chl_opt|cf-chl-bypass/i.test(text)) throw fail('CHALLENGE', 'Проверка браузера');
      return text;
    });
  }

  function getJSON(url) {
    return getText(url).then(function (text) { return JSON.parse(text); });
  }

  // Выполнить fn для всех элементов, не больше PARALLEL одновременно; порядок сохраняется
  function pool(list, fn) {
    var out = new Array(list.length);
    var next = 0;
    function worker() {
      if (next >= list.length) return Promise.resolve();
      var i = next++;
      return fn(list[i], i).then(function (r) { out[i] = r; return worker(); });
    }
    var workers = [];
    for (var w = 0; w < PARALLEL; w++) workers.push(worker());
    return Promise.all(workers).then(function () { return out; });
  }

  // ---------- разбор ----------
  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };

  function decode(s) {
    return String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, function (m, c) {
      if (c.charAt(0) === '#') {
        var n = c.charAt(1) === 'x' || c.charAt(1) === 'X' ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
        return n <= 0x10ffff ? String.fromCodePoint(n) : m;
      }
      return ENT.hasOwnProperty(c) ? ENT[c] : m;
    });
  }

  function clean(s) {
    return decode(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  }

  function pick(text, re) {
    var m = re.exec(text);
    return m ? m[1] : '';
  }

  function all(text, re) {
    var out = [], m;
    while ((m = re.exec(text))) out.push(m);
    return out;
  }

  function abs(url) {
    url = decode(url || '').trim();
    if (!url) return '';
    if (url.indexOf('//') === 0) return 'https:' + url;
    if (url.charAt(0) === '/') return SITE + url;
    return /^https?:\/\//.test(url) ? url : '';
  }

  function isId(id) {
    return typeof id === 'string' && id.length <= 150 && /^[a-z0-9][a-z0-9_-]*$/.test(id) &&
      !/^(all-catalog|search|update|schedule|rand|tags|actors|profile|logout|oauth|api)$/.test(id);
  }

  function checkId(id) {
    if (!isId(id)) throw fail('BAD_ID', 'Некорректный id: ' + id);
  }

  // Делит названия: первое без кириллицы считается оригинальным
  function splitNames(names) {
    var list = (names || []).map(clean).filter(Boolean);
    var original = list.filter(function (n) { return !/[а-яёіїєґ]/i.test(n); })[0] || '';
    return { original: original, alt: list.filter(function (n) { return n !== original; }) };
  }

  function makeItem(o) {
    return {
      id: o.id, title: o.title || '', originalTitle: o.originalTitle || '', altTitles: o.altTitles || [],
      poster: o.poster || '', year: o.year || null, type: o.type || '', country: o.country || '',
      description: o.description || '', genres: o.genres || [], rating: o.rating || null,
      votes: o.votes || null, seriesLabel: o.seriesLabel || '', category: o.category || 'doramy'
    };
  }

  // оценка сайта по 10-балльной шкале -> 0..5
  function five(x) {
    var n = parseFloat(x);
    return n > 0 ? Math.round(Math.min(n, 10) * 5) / 10 : null;
  }

  // запись из JSON каталога
  function fromApi(r) {
    var names = splitNames(r.alternative_names);
    var poster = r.poster || {};
    return makeItem({
      id: String(r.url || '').replace(/^\//, ''),
      title: clean(r.name),
      originalTitle: names.original,
      altTitles: names.alt,
      poster: abs(poster.x2 || poster.x1),
      year: r.start_year || null,
      type: r.is_film ? 'фильм' : 'сериал',
      country: (r.countries || [])[0] || '',
      description: clean(r.full_description),
      genres: (r.genres || []).map(function (g) { return g.toLowerCase(); }),
      rating: five(r.rating),
      votes: parseInt(String(r.votes_label || '').replace(/\D/g, ''), 10) || null,
      category: r.is_film ? 'film' : 'doramy'
    });
  }

  function characteristic(html, label) {
    return clean(pick(html, new RegExp('>\\s*' + label + ':\\s*</span>\\s*<span[^>]*>([\\s\\S]*?)</span>')));
  }

  // страница тайтла -> Item
  function parseTitle(html, id) {
    var title = clean(pick(html, /<li class="current"[^>]*>\s*<span itemprop="name">([\s\S]*?)<\/span>/));
    if (!title) throw fail('PARSE', 'Не найдена карточка тайтла ' + id);
    var about = html.slice(Math.max(0, html.indexOf('id="about-serial"')));
    var isFilm = html.indexOf('film-catalog') !== -1;
    var alt = clean(pick(about, /class="about-serial-header__subtitle"[^>]*>([\s\S]*?)<\/div>/));
    var poster = pick(about, /<div class="about-serial-poster">\s*<img[^>]*?data-srcset="([^"\s]+)/) ||
      pick(html, /<meta property="og:image" content="([^"]+)"/);
    var genres = clean(pick(about, /itemprop="genre">([\s\S]*?)<\/span>/));
    var total = isFilm ? 0 : parseInt(characteristic(about, 'Количество серий'), 10) || 0;
    var aired = 0;
    if (!isFilm) parseEpisodeCards(html).forEach(function (e) { if (e.number > aired) aired = e.number; });
    var label = '';
    if (aired && total && aired < total) label = aired + ' из ' + total + ' серий';
    else if (total || aired) label = 'Серий: ' + (total || aired);
    return makeItem({
      id: id,
      title: title,
      originalTitle: characteristic(about, 'Оригинальное'),
      altTitles: alt ? alt.split(' / ').map(function (s) { return s.trim(); }).filter(Boolean) : [],
      poster: abs(poster),
      year: parseInt(pick(characteristic(about, 'Дата выхода'), /(\d{4})/), 10) || null,
      type: isFilm ? 'фильм' : 'сериал',
      country: characteristic(about, 'Страна').split(/\s*,\s*/)[0],
      description: clean(pick(about, /itemprop="description">([\s\S]*?)<\/div>/)),
      genres: genres ? genres.toLowerCase().split(/\s*,\s*/) : [],
      rating: five(pick(about, /itemprop="ratingValue" content="([\d.]+)"/)),
      votes: parseInt(pick(about, /itemprop="ratingCount" content="(\d+)"/), 10) || null,
      seriesLabel: label,
      category: isFilm ? 'film' : 'doramy'
    });
  }

  // карточки серий на странице тайтла; анонсы и серии только с превью пропускаются
  function parseEpisodeCards(html) {
    var start = html.indexOf('serial-list-episodes');
    if (start === -1) return [];
    var end = html.indexOf('id="about-serial"', start);
    var parts = html.slice(start, end === -1 ? html.length : end).split(/<div class="short-cinematic short-cinematic--episode/).slice(1);
    var out = [], seen = {};
    parts.forEach(function (p) {
      var id = pick(p, /<a href="(?:https:\/\/dorama\.land)?\/([^"#?\/]+)"/);
      if (!isId(id) || seen[id]) return;
      var sounds = all(p, /<a href="[^"#]*#([^"]*)">\s*<span>([\s\S]*?)<\/span>/g)
        .map(function (m) { return { id: decode(m[1]), name: clean(m[2]), embedUrl: null, streams: null }; })
        .filter(function (v) { return !/^Превью/i.test(v.name); });
      if (!sounds.length) return;
      seen[id] = true;
      var num = clean(pick(p, /class="short-cinematic__episode-number">([\s\S]*?)<\/span>/));
      var preview = pick(p, /srcset="[^"]*,\s*([^"\s,]+) 2x"/) || pick(p, /<img[^>]*?\ssrc="([^"]+)"/);
      out.push({ id: id, number: parseInt(num, 10) || null, name: num, preview: abs(preview), sounds: sounds });
    });
    return out;
  }

  // страница серии или фильма -> список озвучек
  function parsePlayers(html) {
    var voices = [];
    all(html, /<a role="tab"[^>]*?data-sound-id="([^"]*)"[^>]*?data-url-player="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g).forEach(function (m) {
      var url = abs(m[2]), name = clean(m[3]).replace(/^Озвучка\s+/i, '');
      if (url && !/^Превью/i.test(name)) voices.push({ id: decode(m[1]).replace(/^#/, ''), name: name, embedUrl: url, streams: null });
    });
    if (!voices.length && !/data-sound-id=/.test(html)) {
      var single = abs(pick(html, /<iframe[^>]*?id="lazy-player\d*"[^>]*?data-src="([^"]+)"/) ||
        pick(html, /<iframe[^>]*?data-src="([^"]+)"[^>]*?id="lazy-player\d*"/));
      if (single) voices.push({ id: 'default', name: 'Основной плеер', embedUrl: single, streams: null });
    }
    return voices;
  }

  function episode(o) {
    return Object.assign({ season: null, preview: '', thumbnails: '', skip: { opening: null, ending: null } }, o);
  }

  function parseSearch(html) {
    return html.split('<div class="search-item">').slice(1).map(function (b) {
      var id = pick(b, /<a href="(?:https:\/\/dorama\.land)?\/([^"#?\/]+)" class="search-item-wrap"/);
      return { id: id, title: clean(pick(b, /class="search-item__title[^"]*">([\s\S]*?)<\/h2>/)) };
    }).filter(function (r) { return isId(r.id) && r.title; });
  }

  // лента новых серий: названия тайтлов и ссылка на последнюю серию, без повторов
  function parseFeed(html) {
    var out = [], seen = {};
    html.split('<div class="short-cinematic short-cinematic--episode').slice(1).forEach(function (b) {
      var href = pick(b, /<a href="(?:https:\/\/dorama\.land)?\/([^"#?\/]+)"/);
      var name = clean(pick(b, /class="short-cinematic__title">([\s\S]*?)<\/div>/));
      if (!name || !isId(href) || seen[name]) return;
      seen[name] = true;
      var number = clean(pick(b, /class="short-cinematic__episode-number">([\s\S]*?)<\/span>/));
      out.push({ name: name, episode: href, label: number });
    });
    return out;
  }

  // ---------- каталог ----------
  function catalog(query, offset) {
    return getJSON(API + 'html/serials?limit=' + LIMIT + '&offset=' + offset + (query ? '&' + query : ''));
  }

  function catalogAll(query) {
    return catalog(query, 0).then(function (first) {
      var offsets = [];
      for (var o = LIMIT; o < first.total; o += LIMIT) offsets.push(o);
      return pool(offsets, function (o) { return catalog(query, o); }).then(function (pages) {
        return pages.reduce(function (acc, p) { return acc.concat(p.items); }, first.items);
      });
    });
  }

  // ---------- поиск ----------
  var INDEX_KEY = 'zp.doramaland.index', DAY = 24 * 60 * 60 * 1000;
  var index = null, building = null;

  function storage() { return ZP.storage || (typeof window === 'object' ? window.localStorage : null); }

  function saved() {
    if (!index && storage()) {
      try { index = JSON.parse(storage().getItem(INDEX_KEY)); } catch (e) { index = null; }
    }
    return index;
  }

  // только то, что нужно для поиска и карточки в списке: целиком каталог в память телевизора не кладём
  function compact(r) {
    return { url: r.url, name: r.name, alternative_names: r.alternative_names, poster: { x2: r.poster && (r.poster.x2 || r.poster.x1) },
      is_film: r.is_film, start_year: r.start_year, rating: r.rating, countries: r.countries, genres: r.genres };
  }

  // страницы по одной, чтобы не нагружать сайт
  function build() {
    if (building) return building;
    var items = [];
    var step = function (offset) {
      return catalog('', offset).then(function (p) {
        items = items.concat(p.items.map(compact));
        if (p.items.length && offset + LIMIT < p.total) return step(offset + LIMIT);
        index = { at: Date.now(), items: items };
        // не поместилось в память телевизора: копия живёт до выхода из приложения
        try { if (storage()) storage().setItem(INDEX_KEY, JSON.stringify(index)); } catch (e) { console.warn('dorama: каталог не сохранён'); }
      });
    };
    building = step(0).then(function () { building = null; }, function (e) {
      building = null;
      console.warn('dorama: каталог не скачан: ' + e.message);
    });
    return building;
  }

  function norm(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9가-힣぀-ヿ一-鿿]+/g, ' ').trim();
  }

  function findSaved(items, query) {
    var words = norm(query).split(' ');
    var found = [];
    items.forEach(function (r) {
      var names = [r.name].concat(r.alternative_names || []).map(norm);
      var hit = names.filter(function (n) { return words.every(function (w) { return n.indexOf(w) !== -1; }); })[0];
      if (hit !== undefined) found.push({ r: r, starts: names.some(function (n) { return n.indexOf(words.join(' ')) === 0; }) });
    });
    found.sort(function (a, b) { return (b.starts - a.starts) || ((b.r.start_year || 0) - (a.r.start_year || 0)); });
    return found.slice(0, 40).map(function (f) { return fromApi(f.r); });
  }

  // название -> Item для выходящих и свежих тайтлов (лента не содержит их id)
  var indexPromise = null;
  function nameIndex() {
    if (!indexPromise) {
      var year = new Date().getFullYear();
      indexPromise = catalogAll('status_id%5B%5D=0').then(function (ongoing) {
        return catalogAll('status_id%5B%5D=1&min_year=' + year).then(function (done) {
          var map = Object.create(null);
          ongoing.concat(done).forEach(function (r) {
            var item = fromApi(r);
            if (!map[item.title]) map[item.title] = item;
          });
          return map;
        });
      });
      indexPromise.catch(function () { indexPromise = null; });
    }
    return indexPromise;
  }

  function details(id) {
    return Promise.resolve().then(function () {
      checkId(id);
      return getText(SITE + '/' + id).then(function (html) { return parseTitle(html, id); });
    });
  }

  // тайтл из ленты, которого нет в индексе: адрес берём со страницы серии
  function bySeriesPage(entry) {
    return getText(SITE + '/' + entry.episode).then(function (html) {
      var id = pick(html, /data-serial-url="\/([^"]+)"/) || (parsePlayers(html).length ? entry.episode : '');
      return details(id);
    });
  }

  var feedSeen = Object.create(null);
  function latestFeed(page, category) {
    return Promise.all([getText(API + 'html/episodes?page=' + page), nameIndex()]).then(function (res) {
      var html = res[0], map = res[1];
      if (page === 1) feedSeen = Object.create(null);
      var entries = parseFeed(html).filter(function (e) {
        return !(e.name in feedSeen) || feedSeen[e.name] === page;
      });
      entries.forEach(function (e) { feedSeen[e.name] = page; });
      var lost = 0;
      return pool(entries, function (e) {
        var found = map[e.name] ? Promise.resolve(map[e.name]) : bySeriesPage(e);
        return found.then(function (item) {
          // копия: индекс общий для всех страниц ленты
          var copy = Object.assign({}, item);
          if (copy.type !== 'фильм' && e.label) copy.seriesLabel = e.label;
          return copy;
        }).catch(function (err) {
          if (err.code === 'CHALLENGE') throw err;
          lost++;
          return makeItem({ id: e.episode, title: e.name });
        });
      }).then(function (items) {
        if (lost) console.warn('dorama: не удалось определить тайтлов из ленты: ' + lost);
        return {
          items: items.filter(function (i) { return category !== 'doramy' || i.category === 'doramy'; }),
          hasMore: html.indexOf('short-cinematic') !== -1
        };
      });
    });
  }

  // фильмы: у каталога нет сортировки по дате, поэтому идём по годам от новых к старым
  var yearTotals = {};
  function latestFilms(page) {
    var skip = (page - 1) * LIMIT;
    var top = new Date().getFullYear() + 1;
    function step(year) {
      if (year < 1970) return Promise.resolve({ items: [], hasMore: false });
      if (yearTotals[year] !== undefined && skip >= yearTotals[year]) {
        skip -= yearTotals[year];
        return step(year - 1);
      }
      // status_id 0 и 1: без анонсов («Скоро на сайте»)
      return catalog('type_id%5B%5D=3&status_id%5B%5D=0&status_id%5B%5D=1&min_year=' + year + '&max_year=' + year, skip).then(function (d) {
        yearTotals[year] = d.total;
        if (skip >= d.total) {
          skip -= d.total;
          return step(year - 1);
        }
        return { items: d.items.map(fromApi), hasMore: skip + d.items.length < d.total || year > 1970 };
      });
    }
    return step(top);
  }

  ZP.register({
    id: 'doramaland', name: 'Dorama.land', icon: '', apiVersion: 1,
    categories: ['doramy', 'film'],
    fullCatalog: false,

    latest: function (page, category) {
      page = Math.max(1, parseInt(page, 10) || 1);
      if (category === 'film') return latestFilms(page);
      if (category && category !== 'doramy') return Promise.resolve({ items: [], hasMore: false });
      return latestFeed(page, category);
    },

    search: function (query) {
      var q = String(query || '').trim();
      if (!norm(q)) return Promise.resolve([]);
      var copy = saved();
      if (!copy || Date.now() - copy.at > DAY) build();
      // вчерашняя копия годится, пока качается свежая
      if (copy) return Promise.resolve(findSaved(copy.items, q));
      // быстрый поиск сайта отдаёт только несколько первых совпадений
      return getText(API + 'html/search/short?q=' + encodeURIComponent(q)).then(function (html) {
        return pool(parseSearch(html), function (r) {
          return details(r.id).catch(function (err) {
            if (err.code === 'CHALLENGE') throw err;
            console.warn('dorama: карточка не прочитана: ' + r.id);
            return makeItem(r);
          });
        });
      });
    },

    details: details,

    episodes: function (id) {
      return Promise.resolve().then(function () {
        checkId(id);
        return getText(SITE + '/' + id);
      }).then(function (html) {
        if (html.indexOf('film-catalog') !== -1) {
          var voices = parsePlayers(html);
          if (!voices.length) throw fail('PLAYER', 'Нет пригодного плеера');
          return [episode({ id: '1', number: 1, name: 'Фильм', voices: voices })];
        }
        var cards = parseEpisodeCards(html).sort(function (a, b) { return a.number - b.number; });
        if (!cards.length && html.indexOf('serial-list-episodes') === -1) throw fail('PLAYER', 'Нет пригодного плеера');
        return cards.map(function (c) {
          return episode({
            id: String(c.number), number: c.number, name: c.number + ' серия', preview: c.preview,
            voices: c.sounds,
            // адрес плеера есть только на странице самой серии
            resolve: function () { return getText(SITE + '/' + c.id).then(parsePlayers); }
          });
        });
      });
    }
  });
})();
