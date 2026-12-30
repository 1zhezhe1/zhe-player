(function () {
  var ZP = window.ZP;
  var ui = ZP.ui = {view: 'anime', query: '', found: null, clearAsked: false};

  ui.LISTS = {fav: ['★', 'Избранное'], watching: ['▶', 'Смотрю'], planned: ['＋', 'Буду смотреть'], done: ['✓', 'Посмотрел'], dropped: ['✕', 'Брошено'], ignored: ['⊘', 'Игнорировать']};
  ui.HIDDEN = ['done', 'dropped', 'ignored'];
  ui.CATS = {anime: ['АН', 'Аниме'], doramy: ['ДР', 'Дорамы'], serial: ['СР', 'Сериалы'], film: ['ФМ', 'Фильмы'], cartoon: ['МФ', 'Мультфильмы'], adult: ['18+', 'Adult']};

  // хранилище может быть запрещено: тогда работаем из памяти
  try { ui.storage = window.localStorage; } catch (e) { ui.storage = {getItem: function () { return null; }, setItem: function () {}}; }
  ui.store = ZP.createStore(ui.storage);

  ui.$ = function (s) { return document.querySelector(s); };
  ui.el = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  };
  ui.focusable = function (e, fn) { e.classList.add('f'); e.tabIndex = -1; e.onclick = fn; return e; };
  ui.button = function (parent, key, text, on, fn) {
    var b = ui.focusable(ui.el('div', 'btn' + (on ? ' on' : ''), text), fn);
    b.dataset.key = key;
    parent.appendChild(b);
    return b;
  };
  ui.focusKey = function (scope, key) {
    var list = scope.querySelectorAll('[data-key]');
    for (var i = 0; i < list.length; i++) if (list[i].dataset.key === key) { list[i].focus({preventScroll: true}); return true; }
    var first = scope.querySelector('.f');
    if (first) first.focus({preventScroll: true});
    return false;
  };
  ui.picture = function (e, url) {
    e.style.backgroundImage = url ? 'url("' + String(url).replace(/["\\\n]/g, '') + '")' : 'linear-gradient(160deg,#2a2f45,#141620)';
  };
  ui.time = function (s) { var sec = Math.floor(s % 60); return Math.floor(s / 60) + ':' + (sec < 10 ? '0' : '') + sec; };

  ui.adapter = function (id) { return ZP.sources().filter(function (a) { return a.id === id; })[0]; };
  ui.sourceName = function (id) { var a = ui.adapter(id); return a ? a.name : id; };
  // каталог описаний (info) нигде не называется: в подписях только источники с видео
  ui.named = function (a) { return a && !a.info; };
  ui.sourcesFor = function (category) {
    return ui.store.activeSources(ZP.sources()).filter(function (a) { return a.categories.indexOf(category) !== -1; });
  };
  ui.defaultSource = function (category) {
    var list = ui.sourcesFor(category), saved = ui.store.settings().def[category];
    if (list.some(function (a) { return a.id === saved; })) return saved;
    // пока не выбрано вручную, порядок задаёт источник с видео, а не каталог описаний
    var main = list.filter(function (a) { return !a.info; })[0] || list[0];
    return main ? main.id : '';
  };
  // приложение само помечает, из какого источника тайтл
  ui.tag = function (sourceId, items) {
    return items.filter(function (i) { return !i.blocked; }).map(function (i) { return Object.assign({}, i, {sourceId: sourceId}); });
  };

  ui.card = function (item) {
    var c = ui.focusable(ui.el('div', 'card'), function () { ui.openTitle(item); });
    var pic = ui.el('div', 'pic');
    ui.picture(pic, item.poster);
    if (item.rating) pic.appendChild(ui.el('div', 'badge', item.rating));
    if (ui.store.hasNew(item)) pic.appendChild(ui.el('div', 'tag', 'новые серии'));
    else if (item.seriesLabel) pic.appendChild(ui.el('div', 'tag', item.seriesLabel));
    var last = ui.store.last(item);
    if (last) { var bar = ui.el('div', 'bar'), fill = ui.el('i'); fill.style.width = last.pct + '%'; bar.appendChild(fill); pic.appendChild(bar); }
    var sources = (item.sources || [{sourceId: item.sourceId}]).filter(function (s) { return ui.named(ui.adapter(s.sourceId)); }).map(function (s) { return ui.sourceName(s.sourceId); });
    c.appendChild(pic);
    c.appendChild(ui.el('div', 'name', item.title));
    c.appendChild(ui.el('div', 'year', [item.year, sources.join(' + ')].filter(Boolean).join(' · ')));
    c.dataset.key = item.sourceId + ':' + item.id;
    c.onfocus = function () { ui.$('#bg').style.backgroundImage = pic.style.backgroundImage; };
    return c;
  };
})();
