// lostfilms.fun: одна страница сайта — один сезон. Видео только в чужом плеере из iframe.
(function () {
  var ZP = typeof module === 'object' ? require('../app/js/core.js') : window.ZP;
  var BASE = 'https://lostfilms.fun';

  function text(s) {
    return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
      .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function first(html, re) { var m = re.exec(html); return m ? m[1] : ''; }
  function idOf(href) { return first(href, /lostfilms\.fun\/([^"?#]+)\.html/); }
  function absolute(src) { return src ? (src.indexOf('//') === 0 ? 'https:' + src : src.charAt(0) === '/' ? BASE + src : src) : ''; }
  function season(s) { var n = parseInt(first(s, /(\d+)\s*[сС]езон/), 10); return isNaN(n) ? null : n; }
  function year(s) { var n = parseInt(first(s, /(?:^|\D)((?:19|20)\d\d)(?:\D|$)/), 10); return isNaN(n) ? null : n; }
  function base(o) {
    return Object.assign({originalTitle: '', type: 'сериал', description: '', genres: [], rating: null, votes: 0, seriesLabel: '', category: 'serial'}, o);
  }
  function card(html) {
    var href = first(html, /class="short-img" href="([^"]+)"/), label = text(first(html, /class="custom-update">([\s\S]*?)<\/div>/));
    var id = idOf(href), title = text(first(html, /<h3>([\s\S]*?)<\/h3>/));
    return id && title ? base({id: id, title: title, poster: absolute(first(html, /<img src="([^"]+)"/)), year: year(id.replace(/^\d+/, '')), seriesLabel: label}) : null;
  }
  function parseList(html) { return html.split('class="short-item"').slice(1).map(card).filter(Boolean); }

  function info(html, label) {
    return first(html, new RegExp('<div class="info-label">' + label + ':</div>\\s*<div class="info-desc">([\\s\\S]*?)</div>'));
  }
  function parseDetails(html, id) {
    var h1 = text(first(html, /<h1[^>]*>([\s\S]*?)<\/h1>/));
    var links = info(html, 'Жанр').split('</a>').map(text).map(function (g) { return g.replace(/^\/\s*/, '').toLowerCase(); });
    var s = season(h1);
    return base({
      id: id, title: h1.replace(/\s+\d+\s*[сС]езон[\s\S]*$/, '').replace(/\s*смотреть онлайн[\s\S]*$/, '').trim(),
      poster: absolute(first(html, /<div class="poster"><img src="([^"]+)"/)), year: year(h1),
      description: text(first(html, /class="full-text clearfix desc-text"[^>]*>([\s\S]*?)<\/div>/)),
      genres: links.filter(function (g) { return g && g !== 'сериал'; }), seriesLabel: s ? s + ' сезон' : ''
    });
  }
  function parseEpisodes(html) {
    var src = first(html, /class="playerCode">\s*<iframe[^>]*\ssrc="([^"]+)"/);
    if (!src) return [];
    src = absolute(src.replace(/&amp;/g, '&'));
    // у невышедших сезонов на месте плеера трейлер: это не серия
    if (/youtube|youtu\.be/.test(src)) { var e = new Error('только трейлер'); e.code = 'TRAILER'; throw e; }
    var voice = text(info(html, 'Перевод')) || 'Озвучка сайта';
    var s = season(text(first(html, /<h1[^>]*>([\s\S]*?)<\/h1>/))) || parseInt(first(src, /season=(\d+)/), 10) || null;
    var list = first(html, /id="rl-lenta-bottom">([\s\S]*?)<\/div>\s*<\/div>/);
    var count = (list.match(/\d+\s*серия/g) || []).length || 1;
    var result = [];
    for (var n = 1; n <= count; n++) {
      result.push({id: String(n), season: s, number: n, name: n + ' серия', preview: '', thumbnails: '', skip: {opening: null, ending: null},
        voices: [{id: voice, name: voice, streams: null, embedUrl: src.replace(/episode=\d+/, 'episode=' + n)}]});
    }
    return result;
  }

  function page(id) { return ZP.http.getText(BASE + '/' + id + '.html'); }
  ZP.register({
    id: 'lostfilms', name: 'LostFilms.fun', icon: '', apiVersion: 1, categories: ['serial'], fullCatalog: false,
    latest: function (n) {
      return ZP.http.getText(BASE + (n > 1 ? '/page/' + n + '/' : '/')).then(function (html) {
        return {items: parseList(html), hasMore: html.indexOf('/page/' + (n + 1) + '/') !== -1};
      });
    },
    search: function (query) {
      return ZP.http.getText(BASE + '/index.php?do=search&subaction=search&story=' + encodeURIComponent(query)).then(parseList);
    },
    details: function (id) { return page(id).then(function (html) { return parseDetails(html, id); }); },
    episodes: function (id) { return page(id).then(parseEpisodes); }
  });
})();
