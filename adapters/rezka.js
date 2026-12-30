// rezka.fm: собственные страницы без поиска (robots.txt запрещает адрес поиска сайта).
// Видео — только чужой плеер insertunit, как он стоит на странице: он запускается на телевизоре сам.
// Серии — последнего сезона, по подписи на постере; номер передаётся в адресе плеера.
(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;
  var BASE = 'https://rezka.fm';
  var SECTIONS = {serial: 'series', film: 'films', cartoon: 'cartoons', anime: 'anime'};

  function text(s) {
    return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
      .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function first(html, re) { var m = re.exec(html); return m ? m[1] : ''; }
  function idOf(href) { return first(href, /rezka\.fm\/((?:films|series|cartoons|anime)\/[^"?#]+\.html)/i); }
  function category(id) {
    var section = id.split('/')[0];
    return Object.keys(SECTIONS).filter(function (c) { return SECTIONS[c] === section; })[0] || 'film';
  }
  // подписи на постере: «1 сезон» и «8 серия»; у фильма их нет
  function labels(html) {
    var found = [], re = /short-label-level-\d"[^>]*>\s*<span>([^<]*)<\/span>/g, m;
    while ((m = re.exec(html))) found.push(text(m[1]));
    return found.join(' ');
  }
  function num(s, re) { var n = parseInt(first(s, re), 10); return isNaN(n) ? null : n; }
  function absolute(src) { return src ? (src.indexOf('//') === 0 ? 'https:' + src : src.charAt(0) === '/' ? BASE + src : src) : ''; }
  function year(s) { var n = parseInt(first(s, /(?:^|\D)((?:19|20)\d\d)(?:\D|$)/), 10); return isNaN(n) ? null : n; }
  function base(o) {
    return Object.assign({originalTitle: '', description: '', genres: [], rating: null, votes: 0, seriesLabel: ''}, o);
  }

  function card(html) {
    var href = first(html, /class="short-img[^"]*" href="([^"]+)"/), label = labels(html);
    var id = idOf(href), title = text(first(html, /class="th-title[^"]*"[^>]*>([\s\S]*?)<\/div>/));
    if (!id || !title) return null;
    return base({id: id, title: title, poster: absolute(first(html, /<img src="([^"]+)"/)), year: year(id), type: /сери/.test(label) || category(id) === 'serial' ? 'сериал' : 'фильм',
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
  function parseEpisodes(html) {
    // остальные плееры страницы не берём: в вашей стране закрыты или с токенами в адресе
    var src = absolute(first(html, /<iframe[^>]*\ssrc="([^"]*insertunit\.ws\/embed\/[^"?]+)"/));
    if (!src) return [];
    var head = html.slice(Math.max(0, html.indexOf('class="fimg')), html.indexOf('<h1'));
    var label = labels(head), season = num(label, /(\d+)\s*сезон/), count = num(label, /(\d+)\s*сери/);
    var one = function (id, number, name, url) {
      return {id: id, season: season, number: number, name: name, preview: '', thumbnails: '', skip: {opening: null, ending: null},
        voices: [{id: 'insertunit', name: 'Озвучка в плеере', streams: null, embedUrl: url}]};
    };
    if (!count) return [one('1', season ? null : 1, season ? 'Выбор серий в плеере' : 'Фильм', src)];
    var list = [];
    for (var n = 1; n <= Math.min(count, 2000); n++) list.push(one(String(n), n, n + ' серия', src + '?season=' + (season || 1) + '&episode=' + n));
    return list;
  }

  function page(id) { return ZP.http.getText(BASE + '/' + id); }
  function list(section, n) {
    return ZP.http.getText(BASE + '/' + section + (n > 1 ? '/page/' + n + '/' : '/')).then(function (html) {
      return {items: parseList(html), hasMore: html.indexOf('/' + section + '/page/' + (n + 1) + '/') !== -1};
    });
  }

  ZP.register({
    id: 'rezka', name: 'Rezka.fm', icon: '', apiVersion: 1, categories: ['serial', 'film', 'cartoon', 'anime'], fullCatalog: false,
    latest: function (n, cat) { return list(SECTIONS[cat || 'film'], n); },
    search: function () { return Promise.resolve([]); }, // robots.txt запрещает /*do=search
    details: function (id) { return page(id).then(function (html) { return parseDetails(html, id); }); },
    episodes: function (id) { return page(id).then(function (html) { return parseEpisodes(html); }); }
  });
})();
