// dorama.land: разбор страниц. Видео только в плеере сайта (iframe), ссылки на поток не извлекаются.
(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;
  var BASE = 'https://dorama.land';
  var LISTS = {doramy: '/all-catalog', film: '/tags/doramy-filmy-ah'};

  function decode(s) {
    return String(s || '').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
  }
  function text(s) { return decode(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); }
  function first(html, re) { var m = re.exec(html); return m ? m[1] : ''; }
  function absolute(src) { return src ? (src.indexOf('//') === 0 ? 'https:' + src : src.charAt(0) === '/' ? BASE + src : src) : ''; }
  function idOf(href) { return first(href, /^(?:https:\/\/dorama\.land)?\/([a-z0-9][a-z0-9_-]*)$/i); }
  // в srcset лежит настоящий адрес картинки, src может быть заглушкой ленивой загрузки
  function image(html) {
    return absolute(first(html, /<img[^>]*\sdata-srcset="([^"\s,]+)/) || first(html, /<img[^>]*\ssrcset="([^"\s,]+)/) || first(html, /<img[^>]*\ssrc="([^"]+)"/));
  }
  function year(s) { var n = parseInt(s, 10); return isNaN(n) ? null : n; }
  function genres(s) { return text(s).toLowerCase().split(',').map(function (g) { return g.trim(); }).filter(Boolean); }
  function base(o) {
    return Object.assign({originalTitle: '', poster: '', year: null, type: '', description: '', genres: [], rating: null, votes: 0, seriesLabel: ''}, o);
  }
  function rating(s) { var n = parseFloat(s); return n > 0 ? Math.round(n * 5) / 10 : null; } // у сайта шкала 10, у нас 5

  function parseCatalog(html, category) {
    return html.split(/class="catalog-item catalog-item_/).slice(1).map(function (c) {
      var id = idOf(first(c, /<a[^>]*itemprop="url"[^>]*href="([^"]+)"/));
      var title = text(first(c, /class="catalog-item__title">([\s\S]*?)<\/div>/));
      return id && title ? base({id: id, title: title, poster: image(c), category: category}) : null;
    }).filter(Boolean);
  }
  function parseSearch(html) {
    return html.split('class="search-item"').slice(1).map(function (c) {
      var id = idOf(first(c, /<a href="([^"]+)" class="search-item-wrap"/));
      var title = text(first(c, /class="search-item__title[^"]*">([\s\S]*?)<\/h2>/));
      return id && title ? base({
        id: id, title: title, poster: image(c), category: 'doramy',
        originalTitle: text(first(c, /class="search-item__alternative-title">([\s\S]*?)<\/span>/)),
        rating: rating(first(c, /MyDramaList<\/span><span>([\d.]+)/)),
        genres: genres(first(c, /class="search-item__genre"><span>[^<]*<\/span><span>([\s\S]*?)<\/span>/)),
        description: text(first(c, /class="search-item-description">([\s\S]*?)<\/div>/))
      }) : null;
    }).filter(Boolean);
  }

  // блоки серий на странице сериала; у фильма их нет
  function episodeCards(html) {
    return html.split('short-cinematic--episode').slice(1).map(function (c) {
      var href = first(c, /<a href="([^"]+)" title=/), id = idOf(href);
      var number = parseInt(first(id, /-(\d+)-seriya$/), 10);
      if (!id || isNaN(number)) return null;
      var sounds = [], re = /<a href="[^"#]*#([^"]+)">\s*<span>([\s\S]*?)<\/span>/g, m;
      var box = first(c, /class="short-cinematic__sounds">([\s\S]*?)<\/div>/);
      while ((m = re.exec(box))) sounds.push({id: decode(m[1]), name: text(m[2]), streams: null, embedUrl: null});
      return {page: id, number: number, preview: image(c), sounds: sounds};
    }).filter(Boolean).sort(function (a, b) { return a.number - b.number; });
  }

  function parseDetails(html, id) {
    var cards = episodeCards(html);
    var film = !cards.length;
    var name = first(html, /itemprop="actor"[^>]*>\s*<meta itemprop="name" content="([^"]*)"/)
      || first(html, /<h1[^>]*>\s*(?:Дорама\s+)?([\s\S]*?)\s*(?:\(\d{4}\)|смотреть|<\/h1>)/);
    return base({
      id: id, title: text(name), category: film ? 'film' : 'doramy', type: film ? 'фильм' : 'сериал',
      originalTitle: text(first(html, /Оригинальное:\s*<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/)),
      poster: absolute(first(html, /itemprop="image" href="([^"]+)"/)),
      year: year(first(html, /property="video:release_date" content="(\d{4})/)),
      description: text(first(html, /class="spoiler__content" itemprop="description">([\s\S]*?)<\/div>/)),
      genres: genres(first(html, /itemprop="genre">([\s\S]*?)<\/span>/)),
      rating: rating(first(html, /itemprop="ratingValue" content="([\d.]+)"/)),
      votes: parseInt(first(html, /itemprop="ratingCount" content="(\d+)"/), 10) || 0,
      seriesLabel: film ? '' : cards[cards.length - 1].number + ' серия'
    });
  }

  // озвучки на странице фильма или серии
  function parseVoices(html) {
    var voices = [], re = /<a[^>]*data-sound-id="#?([^"]*)"[^>]*data-url-player="([^"]+)"[^>]*>\s*<h3>([\s\S]*?)<\/h3>/g, m;
    while ((m = re.exec(html))) {
      var name = text(m[3]).replace(/^Озвучка\s+/, '');
      voices.push({id: decode(m[1]), name: name, streams: null, embedUrl: absolute(decode(m[2]))});
    }
    if (voices.length) return voices;
    // одна озвучка: вкладок нет, только сам iframe
    var frame = first(html, /(<iframe[^>]*id="lazy-player2"[^>]*>)/);
    var src = first(frame, /\s(?:data-)?src="([^"]+)"/) || first(html, /property="og:video" content="([^"]+)"/);
    return src ? [{id: 'orig', name: 'Оригинал', streams: null, embedUrl: absolute(decode(src))}] : [];
  }

  function get(path) { return ZP.http.getText(BASE + path); }
  function episode(o) {
    return Object.assign({season: null, preview: '', thumbnails: '', skip: {opening: null, ending: null}}, o);
  }
  function parseEpisodes(html) {
    var cards = episodeCards(html);
    if (!cards.length) {
      var voices = parseVoices(html);
      return voices.length ? [episode({id: '1', number: 1, name: 'Фильм', voices: voices})] : [];
    }
    return cards.map(function (c) {
      return episode({
        id: String(c.number), number: c.number, name: c.number + ' серия', preview: c.preview,
        voices: c.sounds.length ? c.sounds : [{id: 'orig', name: 'Оригинал', streams: null, embedUrl: null}],
        // адрес плеера есть только на странице самой серии: берём его, когда серию открыли
        resolve: function () { return get('/' + c.page).then(parseVoices); }
      });
    });
  }

  ZP.register({
    id: 'doramaland', name: 'Dorama.land', icon: '', apiVersion: 1, categories: ['doramy', 'film'], fullCatalog: false,
    // адрес второй страницы каталога на сохранённой странице не виден, поэтому пока одна
    latest: function (page, category) {
      var cat = category || 'doramy';
      if (page > 1) return Promise.resolve({items: [], hasMore: false});
      return get(LISTS[cat]).then(function (html) { return {items: parseCatalog(html, cat), hasMore: false}; });
    },
    search: function (query) { return get('/search?q=' + encodeURIComponent(query)).then(parseSearch); },
    details: function (id) { return get('/' + id).then(function (html) { return parseDetails(html, id); }); },
    episodes: function (id) { return get('/' + id).then(parseEpisodes); }
  });
})();
