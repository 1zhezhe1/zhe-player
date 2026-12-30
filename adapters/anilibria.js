(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;
  var HOST = 'https://anilibria.top', API = HOST + '/api/v1', LIMIT = 40, genreIds = null;

  function url(path) { return path ? (path.charAt(0) === '/' ? HOST + path : path) : ''; }
  function item(d) {
    var name = d.name || {}, poster = d.poster || {};
    return {
      id: String(d.id), title: name.main || '', originalTitle: name.english || '', year: d.year || null,
      type: (d.type && d.type.description) || '', description: d.description || '',
      poster: url((poster.optimized && poster.optimized.src) || poster.src),
      genres: (d.genres || []).map(function (g) { return g.name.toLowerCase(); }),
      rating: null, votes: 0, seriesLabel: d.episodes_total ? 'серий: ' + d.episodes_total : '',
      blocked: !!(d.is_blocked_by_geo || d.is_blocked_by_copyrights), category: 'anime'
    };
  }
  function page(r, n) { return {items: (r.data || []).map(item), hasMore: n < r.meta.pagination.total_pages}; }
  function mark(m) { return m && m.start != null && m.stop != null ? {start: m.start, end: m.stop} : null; }
  function episode(e) {
    return {
      id: String(e.ordinal), season: null, number: e.ordinal, name: e.ordinal + ' серия',
      preview: url(e.preview && e.preview.src), thumbnails: '', skip: {opening: mark(e.opening), ending: mark(e.ending)},
      voices: [{id: 'anilibria', name: 'AniLibria', embedUrl: null, streams: [1080, 720, 480].map(function (q) {
        return {quality: q + 'p', url: e['hls_' + q]};
      }).filter(function (s) { return s.url; })}]
    };
  }
  function release(id) { return ZP.http.getJSON(API + '/anime/releases/' + id); }
  function genres() {
    if (genreIds) return Promise.resolve(genreIds);
    return ZP.http.getJSON(API + '/anime/catalog/references/genres').then(function (list) {
      genreIds = {};
      list.forEach(function (g) { genreIds[g.name.toLowerCase()] = g.id; });
      return genreIds;
    });
  }
  var YEARS = {'2026': [2026, 2026], '2025': [2025, 2025], '2024': [2024, 2024], '2020–2023': [2020, 2023], '2010-е': [2010, 2019], 'до 2010': [1900, 2009]};

  ZP.register({
    id: 'anilibria', name: 'AniLibria', icon: '', apiVersion: 1, categories: ['anime'], fullCatalog: false,
    latest: function (n) {
      return ZP.http.getJSON(API + '/anime/catalog/releases?page=' + n + '&limit=' + LIMIT).then(function (r) { return page(r, n); });
    },
    browse: function (filters, n) {
      return genres().then(function (ids) {
        var q = ['page=' + n, 'limit=' + LIMIT], range = YEARS[filters.year];
        var wanted = (filters.genres || []).map(function (g) { return ids[g]; }).filter(Boolean);
        if (wanted.length) q.push(encodeURIComponent('f[genres]') + '=' + wanted.join(','));
        if (range) q.push(encodeURIComponent('f[years][from_year]') + '=' + range[0], encodeURIComponent('f[years][to_year]') + '=' + range[1]);
        if (filters.sort === 'rating') q.push(encodeURIComponent('f[sorting]') + '=RATING_DESC');
        return ZP.http.getJSON(API + '/anime/catalog/releases?' + q.join('&')).then(function (r) { return page(r, n); });
      });
    },
    // в ответе поиска нет жанров, без них не проверить взрослые теги — берём карточки
    search: function (query) {
      return ZP.http.getJSON(API + '/app/search/releases?query=' + encodeURIComponent(query)).then(function (list) {
        return Promise.all(list.map(function (d) { return release(d.id); })).then(function (full) { return full.map(item); });
      });
    },
    details: function (id) { return release(id).then(item); },
    episodes: function (id) { return release(id).then(function (r) { return (r.episodes || []).map(episode); }); }
  });
})();
