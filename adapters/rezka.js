// rezka.fm: собственные страницы без поиска (robots.txt запрещает адрес поиска сайта).
// Видео — чужой встроенный плеер (apihdrezka.insertunit.ws), как он стоит на странице, без изменений.
(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;
  var BASE = 'https://rezka.fm';
  var SECTIONS = {serial: ['series'], film: ['films', 'cartoons']};

  function text(s) {
    return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
      .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function first(html, re) { var m = re.exec(html); return m ? m[1] : ''; }
  function idOf(href) { return first(href, /rezka\.fm\/((?:films|series|cartoons)\/[^"?#]+\.html)/); }
  function category(id) { return id.indexOf('series/') === 0 ? 'serial' : 'film'; }
  function absolute(src) { return src ? (src.indexOf('//') === 0 ? 'https:' + src : src.charAt(0) === '/' ? BASE + src : src) : ''; }
  function year(s) { var n = parseInt(first(s, /(?:^|\D)((?:19|20)\d\d)(?:\D|$)/), 10); return isNaN(n) ? null : n; }
  function base(o) {
    return Object.assign({originalTitle: '', description: '', genres: [], rating: null, votes: 0, seriesLabel: ''}, o);
  }

  function card(html) {
    var href = first(html, /class="short-img[^"]*" href="([^"]+)"/), label = text(first(html, /short-label-level-1"[^>]*>\s*<span>([^<]*)<\/span>/));
    var id = idOf(href), title = text(first(html, /class="th-title[^"]*"[^>]*>([\s\S]*?)<\/div>/));
    if (!id || !title) return null;
    return base({id: id, title: title, poster: absolute(first(html, /<img src="([^"]+)"/)), year: year(id), type: category(id) === 'serial' ? 'сериал' : 'фильм',
      category: category(id), seriesLabel: label});
  }
  function parseList(html) {
    return html.split('class="short-item').slice(1).map(card).filter(Boolean);
  }

  function info(html, label) {
    return first(html, new RegExp('<span>' + label + ':</span>\\s*([\\s\\S]*?)<\\/li>'));
  }
  function parseDetails(html, id) {
    var h1 = text(first(html, /<h1[^>]*>([\s\S]*?)<\/h1>/));
    return base({
      id: id, title: h1, year: year(info(html, 'Год')),
      poster: absolute(first(html, /class="fimg[^"]*"[^>]*>\s*<img src="([^"]+)"/)),
      genres: text(info(html, 'Жанр')).toLowerCase().split(/\s+/).filter(Boolean),
      description: text(first(html, /class="bpost-descriptiontitle">[\s\S]*?<\/div>\s*<p>([\s\S]*?)<\/div>/)),
      type: category(id) === 'serial' ? 'сериал' : 'фильм', category: category(id)
    });
  }
  // Один плеер открывает весь сериал целиком (переключение серий — внутри него); у фильма серия ровно одна.
  function parseEpisodes(html, id) {
    var tabs = all(html, /<span[^>]*>([^<]*)<\/span>/g).filter(function (t, n) { return n < 2; });
    var frames = all(html, /class="tabs-b video-box[^"]*">\s*<iframe[^>]*\ssrc="([^"]+)"/g);
    if (!frames.length) return [];
    var voices = frames.map(function (src, n) { return {id: 'p' + n, name: 'Плеер ' + (n + 1), streams: null, embedUrl: absolute(src)}; });
    var whole = category(id) === 'serial';
    return [{id: '1', season: null, number: whole ? null : 1, name: whole ? 'Выбор серий в плеере' : 'Фильм',
      preview: '', thumbnails: '', skip: {opening: null, ending: null}, voices: voices}];
  }
  function all(html, re) { var r = [], m; while ((m = re.exec(html))) r.push(m[1]); return r; }

  function page(id) { return ZP.http.getText(BASE + '/' + id); }
  function list(section, n) {
    return ZP.http.getText(BASE + '/' + section + (n > 1 ? '/page/' + n + '/' : '/')).then(function (html) {
      return {items: parseList(html), hasMore: html.indexOf('/' + section + '/page/' + (n + 1) + '/') !== -1};
    });
  }

  ZP.register({
    id: 'rezka', name: 'Rezka.fm', icon: '', apiVersion: 1, categories: ['serial', 'film'], fullCatalog: false,
    latest: function (n, cat) {
      return Promise.all(SECTIONS[cat || 'film'].map(function (s) { return list(s, n); }))
        .then(function (r) { return {items: [].concat.apply([], r.map(function (x) { return x.items; })), hasMore: r.some(function (x) { return x.hasMore; })}; });
    },
    search: function () { return Promise.resolve([]); }, // robots.txt запрещает /*do=search
    details: function (id) { return page(id).then(function (html) { return parseDetails(html, id); }); },
    episodes: function (id) { return page(id).then(function (html) { return parseEpisodes(html, id); }); }
  });
})();
