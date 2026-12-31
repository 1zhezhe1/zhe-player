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
  // картинка грузится, когда элемент появляется на экране: сотни сразу тормозят слабый телевизор
  var watcher = typeof IntersectionObserver === 'function' && new IntersectionObserver(function (entries) {
    entries.forEach(function (x) {
      var e = x.target, load = e.load;
      if (!x.isIntersecting || !load) return;
      e.load = null;
      watcher.unobserve(e);
      load();
    });
  });
  ui.lazy = function (e, load) {
    if (!watcher) return load();
    e.load = load;
    e.classList.add('lazy');
    watcher.observe(e);
  };
  ui.unwatch = function (scope) {
    if (watcher) Array.prototype.forEach.call(scope.querySelectorAll('.lazy'), function (e) { watcher.unobserve(e); });
  };
  ui.lazyPicture = function (e, url) {
    e.url = url;
    ui.lazy(e, function () { ui.picture(e, e.url); });
  };
  ui.picture = function (e, url) {
    if (e.load) { e.url = url; return; } // ещё не показана: запоминаем новый адрес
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

  // дорамы показываются с постером, названием и описанием из каталога описаний
  var infoCache = null, infoWaiting = {}, queue = [], busy = 0;
  function pump() {
    while (busy < 4 && queue.length) {
      busy++;
      queue.shift()(function () { busy--; pump(); });
    }
  }
  ui.lookupInfo = function (item) {
    var source = ZP.sources().filter(function (a) { return a.info; })[0];
    if (!source || item.category !== 'doramy' || item.sourceId === source.id) return Promise.resolve(null);
    var key = item.sourceId + ':' + item.id;
    if (!infoCache) { try { infoCache = JSON.parse(ui.storage.getItem('zp.info2')) || {}; } catch (e) { infoCache = {}; } }
    if (key in infoCache) return Promise.resolve(infoCache[key] || null);
    if (infoWaiting[key]) return infoWaiting[key];
    return (infoWaiting[key] = new Promise(function (done) {
      queue.push(function (free) {
        ZP.findInfo(item, source).then(function (hit) {
          infoCache[key] = hit ? {sourceId: source.id, id: hit.id, title: hit.title, poster: hit.poster, rating: hit.rating} : 0;
          try { ui.storage.setItem('zp.info2', JSON.stringify(infoCache)); } catch (e) { /* только в памяти */ }
          return infoCache[key] || null;
        }).catch(function () { return null; }).then(function (result) { delete infoWaiting[key]; free(); done(result); });
      });
      pump();
    }));
  };

  ui.card = function (item) {
    var c = ui.focusable(ui.el('div', 'card'), function () { ui.openTitle(item); });
    var pic = ui.el('div', 'pic');
    ui.lazyPicture(pic, item.poster);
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
    ui.lookupInfo(item).then(function (hit) {
      if (!hit) return;
      if (hit.poster) { item.poster = hit.poster; ui.picture(pic, hit.poster); }
      if (/[а-яё]/i.test(hit.title) && ZP.franchiseBase(item.title) === item.title) c.querySelector('.name').textContent = hit.title;
      var refs = item.sources || [{sourceId: item.sourceId, id: item.id}];
      if (!refs.some(function (s) { return s.sourceId === hit.sourceId; })) item.sources = refs.concat({sourceId: hit.sourceId, id: hit.id});
    });
    return c;
  };
})();
