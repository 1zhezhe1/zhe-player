// TMDB: каталог и описания на русском. Видео здесь нет — его дают остальные источники.
// Data: The Movie Database (TMDB). Приложение не одобрено и не сертифицировано TMDB.
(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;
  if (!ZP.TMDB_KEY) return; // без ключа пользователя источника нет
  var API = 'https://api.themoviedb.org/3', IMG = 'https://image.tmdb.org/t/p/';
  var ASIA = ['KR', 'CN', 'JP', 'TW', 'TH', 'HK'], SHOWS = '10763,10764,10767'; // новости, реалити, ток-шоу
  var GENRES = {
    movie: {28: 'боевик', 12: 'приключения', 16: 'мультфильм', 35: 'комедия', 80: 'криминал', 99: 'документальный', 18: 'драма', 10751: 'семейный', 14: 'фэнтези', 36: 'история', 27: 'ужасы', 10402: 'музыка', 9648: 'детектив', 10749: 'мелодрама', 878: 'фантастика', 10770: 'телефильм', 53: 'триллер', 10752: 'военный', 37: 'вестерн'},
    tv: {10759: 'боевик и приключения', 16: 'мультфильм', 35: 'комедия', 80: 'криминал', 99: 'документальный', 18: 'драма', 10751: 'семейный', 10762: 'детский', 9648: 'детектив', 10765: 'фантастика и фэнтези', 10766: 'мыльная опера', 10768: 'война и политика', 37: 'вестерн'}
  };
  var YEARS = {'2026': [2026, 2026], '2025': [2025, 2025], '2024': [2024, 2024], '2020–2023': [2020, 2023], '2010-е': [2010, 2019], 'до 2010': [1900, 2009]};

  function get(path, params) {
    var q = Object.assign({api_key: ZP.TMDB_KEY, language: 'ru-RU'}, params || {});
    return ZP.http.getJSON(API + path + '?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&'));
  }
  function image(size, p) { return p ? IMG + size + p : ''; }
  function today() { return new Date().toISOString().slice(0, 10); }

  var COUNTRIES = {KR: 'Южная Корея', CN: 'Китай', JP: 'Япония', TH: 'Таиланд', TW: 'Тайвань', HK: 'Гонконг', PH: 'Филиппины', VN: 'Вьетнам', ID: 'Индонезия', IN: 'Индия', TR: 'Турция'};
  function categoryOf(d, kind) {
    var ids = d.genre_ids || (d.genres || []).map(function (g) { return g.id; });
    var countries = d.origin_country || [];
    if (ids.indexOf(16) !== -1) return d.original_language === 'ja' ? 'anime' : 'cartoon';
    if (kind === 'movie') return 'film';
    return countries.some(function (c) { return ASIA.indexOf(c) !== -1; }) ? 'doramy' : 'serial';
  }
  function item(d, kind) {
    var ids = d.genre_ids || (d.genres || []).map(function (g) { return g.id; });
    var date = d.release_date || d.first_air_date || '';
    return {
      id: kind + '-' + d.id, title: d.title || d.name || '', originalTitle: d.original_title || d.original_name || '',
      poster: image('w342', d.poster_path), year: parseInt(date, 10) || null, type: kind === 'movie' ? 'фильм' : 'сериал',
      description: d.overview || '', genres: ids.map(function (i) { return GENRES[kind][i]; }).filter(Boolean),
      rating: d.vote_average ? Math.round(d.vote_average * 5) / 10 : null, votes: d.vote_count || 0, seriesLabel: '',
      country: (d.origin_country || []).map(function (c) { return COUNTRIES[c]; }).filter(Boolean)[0] || '',
      category: categoryOf(d, kind), date: date
    };
  }
  function items(list, kind) {
    return (list || []).filter(function (d) { return !d.adult && (d.title || d.name); })
      .map(function (d) { return item(d, kind || d.media_type); });
  }

  // какие списки TMDB нужны разделу
  function queries(category) {
    if (category === 'doramy') return [['tv', {with_origin_country: ASIA.join('|'), without_genres: '16,' + SHOWS}]];
    if (category === 'serial') return [['tv', {without_genres: '16,' + SHOWS}]];
    if (category === 'film') return [['movie', {without_genres: '16'}]];
    var extra = category === 'anime' ? {with_genres: '16', with_original_language: 'ja'} : {with_genres: '16'};
    return [['tv', extra], ['movie', extra]];
  }
  function discover(category, page, filters) {
    var f = filters || {genres: []};
    var list = queries(category).filter(function (q) { return !f.type || (q[0] === 'movie') === (f.type === 'фильм'); });
    return Promise.all(list.map(function (q) {
      var kind = q[0], dateField = kind === 'movie' ? 'primary_release_date' : 'first_air_date';
      // новое сверху; порог голосов отсекает пустые карточки без перевода и постера
      var params = Object.assign({page: page, include_adult: false, sort_by: dateField + '.desc', 'vote_count.gte': 3}, q[1]);
      params[dateField + '.lte'] = today();
      var ids = f.genres.map(function (name) {
        return Object.keys(GENRES[kind]).filter(function (i) { return GENRES[kind][i] === name; })[0];
      });
      if (ids.some(function (i) { return !i; })) return Promise.resolve({results: [], total_pages: 0});
      if (ids.length) params.with_genres = (params.with_genres ? [params.with_genres] : []).concat(ids).join(',');
      var code = f.country && Object.keys(COUNTRIES).filter(function (c) { return COUNTRIES[c] === f.country; })[0];
      if (code && category === 'doramy') params.with_origin_country = code;
      var range = YEARS[f.year];
      if (range) {
        params[dateField + '.gte'] = range[0] + '-01-01';
        if (range[1] + '-12-31' < params[dateField + '.lte']) params[dateField + '.lte'] = range[1] + '-12-31';
      }
      if (f.sort === 'rating') { params.sort_by = 'vote_average.desc'; params['vote_count.gte'] = 100; }
      return get('/discover/' + kind, params).then(function (r) { r.kind = kind; return r; });
    })).then(function (results) {
      var all = [], more = false;
      results.forEach(function (r) {
        all = all.concat(items(r.results, r.kind));
        if (page < r.total_pages) more = true;
      });
      // сериалы и фильмы приходят двумя списками: сводим по дате
      all.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
      return {items: all.filter(function (i) { return i.category === category; }), hasMore: more};
    });
  }

  function split(id) { var m = String(id).split('-'); return {kind: m[0], num: m[1]}; }
  function certification(d, kind) {
    var list = ((kind === 'movie' ? d.release_dates : d.content_ratings) || {}).results || [];
    var pick = function (country) {
      var r = list.filter(function (x) { return x.iso_3166_1 === country; })[0];
      if (!r) return '';
      return kind === 'movie' ? (r.release_dates.filter(function (x) { return x.certification; })[0] || {}).certification || '' : r.rating;
    };
    return pick('RU') || pick('US');
  }
  function details(id) {
    var r = split(id);
    // у сериалов обычный credits часто пуст: берём список за все сезоны
    var credits = r.kind === 'movie' ? 'credits' : 'aggregate_credits';
    var extra = credits + ',videos,recommendations,alternative_titles,' + (r.kind === 'movie' ? 'release_dates' : 'content_ratings');
    return get('/' + r.kind + '/' + r.num, {append_to_response: extra, include_video_language: 'ru,en,null'}).then(function (d) {
      var out = item(d, r.kind), alt = (d.alternative_titles || {}).titles || (d.alternative_titles || {}).results || [];
      var videos = ((d.videos || {}).results || []).filter(function (v) { return v.site === 'YouTube' && v.type === 'Trailer'; });
      var trailer = videos.filter(function (v) { return v.iso_639_1 === 'ru'; })[0] || videos[0];
      var last = d.last_episode_to_air, next = d.next_episode_to_air;
      Object.assign(out, {
        backdrop: image('w1280', d.backdrop_path),
        altTitles: alt.map(function (a) { return a.title; }).filter(Boolean),
        cast: (((d[credits] || {}).cast) || []).slice(0, 12).map(function (c) { return {id: c.id, name: c.name, role: c.character || ((c.roles || [])[0] || {}).character || '', photo: image('w185', c.profile_path)}; }),
        similar: items((d.recommendations || {}).results, r.kind).slice(0, 14),
        trailer: trailer ? 'https://www.youtube.com/embed/' + trailer.key : '',
        age: certification(d, r.kind),
        nextAt: next && next.air_date ? new Date(next.air_date + 'T00:00:00').getTime() : 0,
        nextNumber: next ? next.episode_number : 0, nextDateOnly: true,
        nextEpisode: next && next.air_date ? next.season_number + ' сезон ' + next.episode_number + ' серия — ' + next.air_date.split('-').reverse().join('.') : '',
        seriesLabel: last ? last.season_number + ' сезон ' + last.episode_number + ' серия' : ''
      });
      if (!d.belongs_to_collection) return out;
      return get('/collection/' + d.belongs_to_collection.id).then(function (c) {
        out.franchise = items((c.parts || []).slice().sort(function (a, b) { return String(a.release_date).localeCompare(String(b.release_date)); }), 'movie');
        return out;
      }, function () { return out; });
    });
  }

  ZP.register({
    id: 'tmdb', name: 'TMDB', icon: '', apiVersion: 1, info: true, fullCatalog: false,
    categories: ['anime', 'doramy', 'serial', 'film', 'cartoon'],
    latest: function (page, category) { return discover(category || 'film', page); },
    browse: function (filters, page, category) { return discover(category, page, filters); },
    search: function (query) {
      return get('/search/multi', {query: query, include_adult: false}).then(function (r) {
        return items((r.results || []).filter(function (d) { return d.media_type === 'movie' || d.media_type === 'tv'; }));
      });
    },
    details: details,
    episodes: function () { return Promise.resolve([]); },
    person: function (id) {
      return get('/person/' + id + '/combined_credits').then(function (r) {
        var list = (r.cast || []).concat((r.crew || []).filter(function (c) { return c.job === 'Director'; }))
          .filter(function (d) { return (d.media_type === 'movie' || d.media_type === 'tv') && !(d.genre_ids || []).some(function (g) { return SHOWS.indexOf(g) !== -1; }); });
        var seen = {};
        return items(list.sort(function (a, b) { return (b.popularity || 0) - (a.popularity || 0); }))
          .filter(function (i) { return !seen[i.id] && (seen[i.id] = true); });
      });
    },
    collections: function (category) {
      var movie = category === 'film', tv = category === 'serial' || category === 'doramy';
      if (!movie && !tv) return Promise.resolve([]);
      var kind = movie ? 'movie' : 'tv';
      var row = function (title, p) { return p.then(function (r) { return {title: title, items: items(r.results, kind).filter(function (i) { return i.category === category; })}; }); };
      var list = [row('Популярно за неделю', get('/trending/' + kind + '/week'))];
      if (movie) list.push(row('Скоро', get('/movie/upcoming')));
      return Promise.all(list);
    }
  });
})();
