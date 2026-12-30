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

  // ---------- страницы сайта: анонсы, онгоинги и расписание, которых нет в API ----------
  var SITE = 'https://animevost.org';
  var DAYS = [['Mon', 'Понедельник'], ['Tue', 'Вторник'], ['Wed', 'Среда'], ['Thu', 'Четверг'], ['Fri', 'Пятница'], ['Sat', 'Суббота'], ['Sun', 'Воскресенье']];
  var ongoingList = null;

  function text(s) { return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
  function first(s, re) { var m = re.exec(s); return m ? m[1] : ''; }
  function siteItems(html) {
    return html.split('class="shortstoryHead"').slice(1).map(function (b) {
      var head = /<h2>\s*<a href="[^"]*\/(\d+)-[^"]*"[^>]*>([\s\S]*?)<\/a>/.exec(b);
      if (!head) return null;
      var poster = first(b, /class="imgRadius" src="([^"]+)"/);
      return item({id: head[1], title: text(head[2]), urlImagePreview: poster.charAt(0) === '/' ? SITE + poster : poster,
        year: first(b, /Год выхода:\s*<\/strong>\s*(\d{4})/), genre: text(first(b, /Жанр:\s*<\/strong>([^<]*)/)), type: text(first(b, /Тип:\s*<\/strong>([^<]*)/))});
    }).filter(Boolean);
  }
  function home() { return ZP.http.getText(SITE + '/'); }
  function ongoings() {
    if (ongoingList) return ongoingList;
    ongoingList = ZP.http.getText(SITE + '/ongoing/').then(function (html) {
      var last = 1, re = /\/ongoing\/page\/(\d+)\//g, m;
      while ((m = re.exec(html))) last = Math.max(last, +m[1]);
      var rest = [];
      for (var n = 2; n <= Math.min(last, 10); n++) rest.push(ZP.http.getText(SITE + '/ongoing/page/' + n + '/'));
      return Promise.all(rest).then(function (pages) { return pages.reduce(function (all, h) { return all.concat(siteItems(h)); }, siteItems(html)); });
    });
    ongoingList.catch(function () { ongoingList = null; });
    return ongoingList;
  }
  function parseSchedule(html, known) {
    return DAYS.map(function (d) {
      var box = first(html, new RegExp('id="raspis' + d[0] + '"[^>]*>([\\s\\S]*?)<\\/div>')), list = [], re = /<a href="[^"]*\/(\d+)-[^"]*"[^>]*>([\s\S]*?)<\/a>/g, m;
      while ((m = re.exec(box))) {
        var title = text(m[2]), time = first(title, /\((\d{1,2}:\d{2})\)\s*$/), id = m[1];
        // жанры нужны для скрытия взрослого контента, берём их из списка онгоингов
        var same = known.filter(function (i) { return i.id === id; })[0];
        list.push({id: id, title: title.replace(/\s*[~–-]\s*\([^()]*\)\s*$/, ''), time: time, genres: same ? same.genres : [], category: 'anime'});
      }
      return {day: d[1], items: list};
    });
  }

  ZP.register({
    id: 'animevost', name: 'AnimeVost', icon: '', apiVersion: 1, categories: ['anime'], fullCatalog: true,
    latest: function (page) {
      var api = ZP.http.getJSON(API + '/last?page=' + page + '&quantity=' + PER_PAGE);
      // на первой странице порядок как на главной сайта: анонсы API не отдаёт
      var site = page === 1 ? home().then(siteItems, function () { return []; }) : Promise.resolve([]);
      return Promise.all([api, site]).then(function (both) {
        var r = both[0], list = (r.data || []).map(item), byId = {};
        list.forEach(function (i) { byId[i.id] = i; });
        var top = both[1].map(function (i) { return byId[i.id] || i; }), used = {};
        top.forEach(function (i) { used[i.id] = true; });
        return {items: top.concat(list.filter(function (i) { return !used[i.id]; })), hasMore: page * PER_PAGE < r.state.count && !!(r.data || []).length};
      });
    },
    collections: function (category) {
      if (category !== 'anime') return Promise.resolve([]);
      return ongoings().then(function (items) { return [{title: 'Онгоинги', items: items}]; });
    },
    schedule: function () {
      return Promise.all([home(), ongoings().catch(function () { return []; })]).then(function (r) { return parseSchedule(r[0], r[1]); });
    },
    search: function (query) {
      return ZP.http.postForm(API + '/search', {name: query}).then(function (r) { return (r.data || []).map(item); },
        function (e) { if (e.code === 'HTTP') return []; throw e; }); // «ничего не найдено» приходит как ошибка
    },
    details: function (id) { return ZP.http.postForm(API + '/info', {id: id}).then(function (r) { return item(r.data[0]); }); },
    episodes: function (id) { return ZP.http.postForm(API + '/playlist', {id: id}).then(episodes); }
  });
})();
