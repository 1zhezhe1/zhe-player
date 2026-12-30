(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;
  var API = 'https://api.animevost.org/v1', PER_PAGE = 40;

  // «Название / Original [1-26 из 46] [OVA]»
  function item(d) {
    var m = String(d.title || '').match(/^(.*?)(?:\s\/\s(.*?))?\s*(?:\[([^\]]*)\])?(?:\s*\[.*\])?$/) || [];
    var votes = +d.votes || 0;
    return {
      id: String(d.id), title: (m[1] || d.title || '').trim(), originalTitle: (m[2] || '').trim(), seriesLabel: m[3] || '',
      poster: d.urlImagePreview || '', year: parseInt(d.year, 10) || null, type: d.type || '',
      description: String(d.description || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ''),
      genres: String(d.genre || '').toLowerCase().split(',').map(function (g) { return g.trim(); }).filter(Boolean),
      rating: votes ? Math.round(d.rating / votes * 10) / 10 : null, votes: votes, ratingSum: +d.rating || 0, category: 'anime'
    };
  }
  function episodes(list) {
    var result = list.map(function (e, index) {
      var n = parseInt(e.name, 10), mk = e.markers || {};
      var mark = function (x) { return x && x.end > x.start ? {start: x.start, end: x.end} : null; };
      return {
        id: isNaN(n) ? e.name : String(n), season: null, number: isNaN(n) ? null : n, name: e.name, order: index,
        preview: e.preview || '', thumbnails: e.thumbnails || '', skip: {opening: mark(mk.opening), ending: mark(mk.ending)},
        voices: [{id: 'animevost', name: 'AnimeVost', embedUrl: null, streams: [{quality: '720p', url: e.hd}, {quality: '480p', url: e.std}].filter(function (s) { return s.url; })}]
      };
    });
    return result.sort(function (a, b) { return a.number === null || b.number === null ? a.order - b.order : a.number - b.number; });
  }

  ZP.register({
    id: 'animevost', name: 'AnimeVost', icon: '', apiVersion: 1, categories: ['anime'], fullCatalog: true,
    latest: function (page) {
      return ZP.http.getJSON(API + '/last?page=' + page + '&quantity=' + PER_PAGE).then(function (r) {
        return {items: (r.data || []).map(item), hasMore: page * PER_PAGE < r.state.count && !!(r.data || []).length};
      });
    },
    search: function (query) {
      return ZP.http.postForm(API + '/search', {name: query}).then(function (r) { return (r.data || []).map(item); },
        function (e) { if (e.code === 'HTTP') return []; throw e; }); // «ничего не найдено» приходит как ошибка
    },
    details: function (id) { return ZP.http.postForm(API + '/info', {id: id}).then(function (r) { return item(r.data[0]); }); },
    episodes: function (id) { return ZP.http.postForm(API + '/playlist', {id: id}).then(episodes); }
  });
})();
