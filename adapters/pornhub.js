// pornhub.com: открытый Webmasters API, видео только в официальном embed-плеере.
(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;
  var API = 'https://www.pornhub.com/webmasters/';

  function toItem(v) {
    return {
      id: String(v.video_id), title: v.title || '', originalTitle: '', poster: v.default_thumb || v.thumb || '',
      year: parseInt(v.publish_date, 10) || null, type: '', description: '',
      genres: (v.categories || []).map(function (c) { return String(c.category).toLowerCase(); }),
      rating: v.rating ? Math.round(v.rating / 2) / 10 : null, // у сайта проценты, у нас шкала 0..5
      votes: v.ratings || 0, seriesLabel: v.duration || '', category: 'adult'
    };
  }
  function search(query, page) {
    return ZP.http.getJSON(API + 'search?search=' + encodeURIComponent(query) + '&page=' + page + '&thumbsize=large_hd'
      + (query ? '' : '&ordering=newest')).then(function (r) { return (r.videos || []).map(toItem); });
  }

  ZP.register({
    id: 'pornhub', name: 'Pornhub', icon: '', apiVersion: 1, categories: ['adult'], fullCatalog: false,
    latest: function (page) { return search('', page || 1).then(function (items) { return {items: items, hasMore: items.length > 0}; }); },
    search: function (query) { return search(query, 1); },
    details: function (id) {
      return ZP.http.getJSON(API + 'video_by_id?thumbsize=large_hd&id=' + encodeURIComponent(id)).then(function (r) { return toItem(r.video); });
    },
    episodes: function (id) {
      return Promise.resolve([{id: 'video', season: null, number: 1, name: 'Видео', preview: '', thumbnails: '', skip: {opening: null, ending: null},
        voices: [{id: 'orig', name: 'Оригинал', streams: null, embedUrl: 'https://www.pornhub.com/embed/' + encodeURIComponent(id)}]}]);
    }
  });
})();
