(function () {
  var ZP = window.ZP, ui = ZP.ui, $ = ui.$, el = ui.el, button = ui.button;
  var feeds = {}, catalogs = {};
  var filters = {genres: [], year: '', type: '', sort: '', country: ''};
  var page = 0, filterCategory = '';
  var PER_PAGE = 28;
  function clearFilters() { filters = {genres: [], year: '', type: '', sort: '', country: ''}; }

  ui.resetFeeds = function () { feeds = {}; page = 0; clearFilters(); };
  function activeFilters() { return filters.genres.length + [filters.year, filters.type, filters.sort, filters.country].filter(Boolean).length; }

  // ---------- загрузка раздела ----------

  function feed(category) {
    return feeds[category] || (feeds[category] = {items: {}, next: {}, more: {}, errors: [], loading: null, filtered: null});
  }
  function loadMore(category) {
    var f = feed(category);
    if (f.loading) return f.loading;
    var sources = ui.sourcesFor(category).filter(function (a) { return f.more[a.id] !== false; });
    if (!sources.length) return Promise.resolve();
    f.errors = [];
    f.loading = Promise.all(sources.map(function (a) {
      var page = f.next[a.id] || 1;
      return a.latest(page, category).then(function (r) {
        f.items[a.id] = (f.items[a.id] || []).concat(ui.tag(a.id, r.items).filter(function (i) { return i.category === category; }));
        f.next[a.id] = page + 1;
        f.more[a.id] = r.hasMore;
      }, function () { f.errors.push(ui.named(a) ? a.name : 'каталог'); });
    })).then(function () {
      f.loading = null;
      // раздел собирается из смешанных страниц (дорамы и фильмы): дочитываем, пока не наберётся ряд
      var deeper = sources.some(function (a) { return f.more[a.id] && f.next[a.id] <= 6; });
      if (!f.errors.length && deeper && merged(category).length < 14) loadMore(category);
      if (ui.view === category) ui.refresh();
    });
    return f.loading;
  }
  function merged(category) {
    var f = feed(category), lists = f.filtered || ui.sourcesFor(category).map(function (a) { return {sourceId: a.id, items: f.items[a.id] || []}; });
    lists.forEach(function (l) { var a = ui.adapter(l.sourceId); l.info = !!(a && a.info); });
    var list = ui.store.visible(ZP.mergeSources(lists, ui.defaultSource(category)));
    return list.filter(function (i) { return !ui.store.has(i, 'ignored'); });
  }
  function catalogOf(adapter) { return catalogs[adapter.id] || (catalogs[adapter.id] = ZP.createCatalog(adapter, ui.storage)); }

  // фильтры: весь каталог там, где его можно скачать; отбор на сервере там, где он есть; иначе по загруженному
  function applyFilters(category) {
    var f = feed(category);
    if (!activeFilters()) { f.filtered = null; return Promise.resolve(); }
    var none = ui.store.ignored();
    var collect = function () {
      return Promise.all(ui.sourcesFor(category).map(function (a) {
        var local = function (items) { return {sourceId: a.id, items: ZP.applyFilters(items, filters, none)}; };
        if (a.fullCatalog) return Promise.resolve(local(catalogOf(a).items()));
        if (a.browse) return a.browse(filters, 1, category).then(function (r) { return {sourceId: a.id, items: ui.tag(a.id, r.items)}; }, function () { return local(f.items[a.id] || []); });
        return Promise.resolve(local(f.items[a.id] || []));
      })).then(function (lists) { f.filtered = lists; if (ui.view === category) ui.refresh(); });
    };
    ui.sourcesFor(category).filter(function (a) { return a.fullCatalog && !catalogOf(a).done(); }).forEach(function (a) {
      var progress = 0;
      catalogOf(a).loadAll(function (n) { if (n - progress >= 300) { progress = n; collect(); } }).then(collect, function () { f.errors = [a.name]; ui.redraw(); });
    });
    return collect();
  }

  // ---------- экраны ----------

  function section(main, title, items, cls) {
    if (!items.length) return;
    var box = el('div', cls);
    items.forEach(function (i) { box.appendChild(ui.card(i)); });
    main.appendChild(el('h2', '', title));
    main.appendChild(box);
  }
  // релизы раздела листаются страницами
  function releases(main, category, list) {
    var f = feed(category), items = list.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
    var more = list.length > (page + 1) * PER_PAGE || (!f.filtered && ui.sourcesFor(category).some(function (a) { return f.more[a.id]; }));
    var pager = function (key) {
      var bar = el('div', 'btns');
      if (page > 0) {
        button(bar, key + 'first', '« В начало', false, function () { turn(category, 0); });
        button(bar, key + 'prev', '‹ Назад', false, function () { turn(category, page - 1); });
      }
      if (more) button(bar, key + 'next', 'Дальше ›', false, function () { turn(category, page + 1); });
      if (bar.firstChild) main.appendChild(bar);
    };
    section(main, 'Все релизы' + (page || more ? ' · страница ' + (page + 1) : ''), items, 'grid');
    if (!items.length && f.loading) main.appendChild(el('h2', '', 'Загружаю…'));
    pager('pager');
    // дочитываем сами, один раз: иначе конец страницы займут другие источники раньше основного
    var main_ = ui.defaultSource(category);
    var thin = f.more[main_] ? (f.items[main_] || []).length < (page + 1) * PER_PAGE : items.length < PER_PAGE && more;
    if (thin && !f.loading && !f.filtered && f.filled !== page) {
      f.filled = page;
      fill(category, (page + 1) * PER_PAGE);
    }
  }
  // дочитываем, пока не наберётся страница: сначала основной источник (остальные встают после него),
  // а когда у него всё — остальные
  function fill(category, need) {
    var f = feed(category), main = ui.defaultSource(category);
    var loaded = function () { return Object.keys(f.items).reduce(function (n, id) { return n + f.items[id].length; }, 0); };
    var enough = function () { return f.more[main] ? (f.items[main] || []).length >= need : merged(category).length >= need; };
    var load = function (tries) {
      // не загрузившийся источник не мешает листать остальные
      if (f.filtered || !tries || enough()) return Promise.resolve();
      var had = loaded(), pages = JSON.stringify(f.next);
      return loadMore(category).then(function () { if (loaded() > had || JSON.stringify(f.next) !== pages) return load(tries - 1); });
    };
    return load(8);
  }
  function turn(category, to) {
    page = to;
    fill(category, (to + 1) * PER_PAGE).then(function () {
      if (ui.view !== category || page !== to) return;
      ui.redraw();
      var card = $('#main .grid .card');
      if (card) { card.focus(); card.scrollIntoView({block: 'center'}); }
    });
  }

  function drawCategory(main, category) {
    var f = feed(category), inCategory = function (i) { return i.category === category; };
    if (!ui.sourcesFor(category).length) return main.appendChild(el('h2', '', 'Пока нет источников'));
    if (!f.filtered && !f.loading && !Object.keys(f.next).length && !f.errors.length) loadMore(category);
    section(main, '★ Избранное', ui.store.list('fav').filter(inCategory), 'row');
    section(main, 'Продолжить просмотр', ui.store.continueList().filter(inCategory), 'row');
    var bar = el('div', 'btns'), n = activeFilters();
    button(bar, 'filters', n ? '☰ Фильтры (' + n + '): ' + filters.genres.concat(filters.country, filters.year, filters.type, filters.sort ? 'по рейтингу' : '').filter(Boolean).join(', ') : '☰ Фильтры', n > 0, openFilters);
    if (f.errors.length) button(bar, 'retry', 'Не загрузилось: ' + f.errors.join(', ') + ' — Повторить', false, function () { f.errors = []; if (n) applyFilters(category); else loadMore(category); });
    main.appendChild(bar);
    if (!n) collections(main, category);
    var list = merged(category);
    releases(main, category, list);
    if (!list.length) main.appendChild(el('h2', '', f.loading ? 'Загружаю…' : 'Ничего не найдено'));
  }
  // подборки источников (популярное за неделю, скоро); загружаются один раз на раздел
  function collections(main, category) {
    var f = feed(category);
    if (!f.rows) {
      f.rows = [];
      ui.sourcesFor(category).forEach(function (source) {
        if (!source.collections) return;
        source.collections(category).then(function (rows) {
          f.rows = f.rows.concat(rows.map(function (r) { return {title: r.title, items: ui.tag(source.id, r.items)}; }));
          if (ui.view === category) ui.redraw();
        }, function () {});
      });
    }
    f.rows.forEach(function (r) { section(main, r.title, ui.store.visible(r.items), 'row'); });
  }

  // все работы актёра показываются на экране поиска
  ui.showPerson = function (sourceId, person) {
    ui.adapter(sourceId).person(person.id).then(function (items) {
      ui.closeTitle();
      ui.go('search');
      ui.query = person.name;
      ui.found = ZP.mergeSources([{sourceId: sourceId, items: ui.tag(sourceId, items)}], sourceId);
      ui.redraw();
      var card = $('#main .card');
      if (card) card.focus();
    }, function () {});
  };
  function drawList(main, name) {
    var list = ui.store.list(name);
    section(main, ui.LISTS[name][1], list, 'grid');
    if (!list.length) main.appendChild(el('h2', '', 'Здесь пока пусто'));
  }
  function drawHistory(main) {
    var list = ui.store.history();
    if (!list.length) return main.appendChild(el('h2', '', 'История пуста'));
    var bar = el('div', 'btns'), grid = el('div', 'grid');
    button(bar, 'clear', ui.clearAsked ? 'Нажмите ещё раз, чтобы очистить' : '✕ Очистить историю', false, function () {
      if (ui.clearAsked) ui.store.clearHistory();
      ui.clearAsked = !ui.clearAsked;
      ui.redraw();
    });
    list.slice(0, 140).forEach(function (h) {
      var c = ui.card(h.item), d = new Date(h.at), two = function (n) { return (n < 10 ? '0' : '') + n; };
      c.querySelector('.year').textContent = [ZP.seasonOf(h.item.title, h.season), h.name].filter(Boolean).join(' · ') + ' · ' + (h.pct > 90 ? 'досмотрено' : h.t ? 'с ' + ui.time(h.t) : 'запускали')
        + ' · ' + two(d.getDate()) + '.' + two(d.getMonth() + 1) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
      grid.appendChild(c);
    });
    main.appendChild(bar);
    main.appendChild(el('h2', '', 'Сначала недавнее'));
    main.appendChild(grid);
  }

  function drawSearch(main) {
    var input = ui.focusable(el('input', 'btn'), function () { runSearch(input.value); });
    input.value = ui.query;
    input.placeholder = 'Название и Enter';
    input.dataset.key = 'query';
    input.style.width = '30rem';
    main.appendChild(input);
    if (!ui.found) return;
    var list = ui.store.visible(ui.found);
    section(main, 'Найдено: ' + ui.query, list, 'grid');
    if (!list.length) main.appendChild(el('h2', '', 'Ничего не найдено'));
  }
  function runSearch(q) {
    q = q.trim();
    if (!q) return;
    ui.query = q;
    var sources = ui.store.activeSources(ZP.sources());
    Promise.all(sources.map(function (a) {
      return a.search(q).then(function (items) { return {sourceId: a.id, items: ui.tag(a.id, items)}; }, function () { return {sourceId: a.id, items: []}; });
    })).then(function (lists) {
      if (ui.view !== 'search' || ui.query !== q) return;
      ui.found = ZP.mergeSources(lists, ui.defaultSource('anime'));
      ui.redraw();
      var card = $('#main .card');
      if (card) card.focus();
    });
  }

  function drawSettings(main) {
    var group = function (title) { var g = el('div', 'btns'); main.appendChild(el('h2', '', title)); main.appendChild(g); return g; };
    var lists = group('Мои списки');
    ui.HIDDEN.forEach(function (k) { button(lists, k, ui.LISTS[k][0] + ' ' + ui.LISTS[k][1] + '  ›', false, function () { ui.go(k, true); }); });
    Object.keys(ui.CATS).forEach(function (cat) {
      var list = ui.sourcesFor(cat).filter(ui.named);
      if (!list.length) return;
      var box = group('Источник по умолчанию: ' + ui.CATS[cat][1]), current = ui.defaultSource(cat);
      list.forEach(function (a) {
        button(box, cat + a.id, (current === a.id ? '✓ ' : '') + a.name, current === a.id, function () { ui.store.setDefault(cat, a.id); ui.resetFeeds(); ui.redraw(); });
      });
    });
    var adult = ui.store.settings().adult;
    button(group('Взрослый контент'), 'adult', adult ? 'Adult: включён' : 'Adult: выключен', adult, function () {
      askPin(function () { ui.resetFeeds(); ui.found = null; ui.menu(); ui.redraw(); });
    });
  }

  ui.render = function () {
    var main = $('#main'), view = ui.view;
    main.textContent = '';
    var head = el('header'), title;
    if (ui.CATS[view]) {
      // «Аниме · основной источник (дополнительные)»
      var first = ui.defaultSource(view), extra = ui.sourcesFor(view).filter(function (a) { return ui.named(a) && a.id !== first; }).map(function (a) { return a.name; });
      title = ui.CATS[view][1] + (ui.named(ui.adapter(first)) ? ' · ' + ui.sourceName(first) : '') + (extra.length ? ' (' + extra.join(', ') + ')' : '');
    }
    else title = {settings: '⚙ Настройки', search: '⌕ Поиск', history: '◷ История', tv: 'ТВ-каналы'}[view] || ui.LISTS[view][1];
    head.appendChild(el('span', '', title));
    head.appendChild(el('span', '', new Date().toTimeString().slice(0, 5)));
    main.appendChild(head);
    if (ui.CATS[view]) drawCategory(main, view);
    else if (view === 'settings') drawSettings(main);
    else if (view === 'search') drawSearch(main);
    else if (view === 'history') drawHistory(main);
    else if (view === 'tv') ui.drawTv(main);
    else drawList(main, view);
  };
  // из фоновой загрузки: ответы, пришедшие подряд, дают одну перерисовку
  var pending = 0;
  ui.refresh = function () {
    if (!pending) pending = setTimeout(function () { pending = 0; ui.redraw(); }, 300);
  };
  // перерисовка без потери фокуса и прокрутки
  ui.redraw = function () {
    var main = $('#main'), top = main.scrollTop, a = document.activeElement;
    var key = a && main.contains(a) ? a.dataset.key : null;
    ui.unwatch(main);
    ui.render();
    main.scrollTop = top;
    if (key) ui.focusKey(main, key);
    else if (a === document.body) ui.first();
    // список ещё грузился, когда открыли раздел: фокус на первую карточку, как только она появилась
    var card = ui.wantCard && $('#main .card');
    if (card) { ui.wantCard = false; card.focus(); }
  };
  ui.first = function () { var f = $('#main .card') || $('#main .f'); if (f) f.focus(); };

  // ---------- меню ----------

  ui.menu = function () {
    var rail = $('#rail');
    rail.textContent = '';
    var add = function (id, icon, label) {
      var on = ui.view === id || (id === 'settings' && ui.HIDDEN.indexOf(ui.view) !== -1);
      var b = ui.focusable(el('div', 'item' + (on ? ' on' : '')), function () { ui.go(id); });
      b.appendChild(el('span', 'ico', icon));
      b.appendChild(el('span', '', label));
      b.dataset.key = id;
      rail.appendChild(b);
    };
    var sep = function () { rail.appendChild(el('div', 'sep')); };
    add('settings', '⚙', 'Настройки');
    add('search', '⌕', 'Поиск');
    sep();
    ['anime', 'doramy', 'serial', 'film', 'cartoon'].forEach(function (k) {
      // мультфильмы даёт только TMDB: без ключа пункта нет
      if (k !== 'cartoon' || ui.sourcesFor(k).length) add(k, ui.CATS[k][0], ui.CATS[k][1]);
    });
    if (ZP.PLAYLIST && ZP.PLAYLIST.m3u) add('tv', 'ТВ', 'ТВ-каналы');
    if (ui.store.settings().adult) add('adult', ui.CATS.adult[0], ui.CATS.adult[1]);
    sep();
    add('history', '◷', 'История');
    Object.keys(ui.LISTS).forEach(function (k) { if (ui.HIDDEN.indexOf(k) === -1) add(k, ui.LISTS[k][0], ui.LISTS[k][1]); });
  };
  ui.openMenu = function () {
    var rail = $('#rail');
    ui.lastFocus = document.activeElement;
    rail.classList.add('open');
    (rail.querySelector('.on') || rail.querySelector('.f')).focus();
  };
  ui.closeMenu = function () { $('#rail').classList.remove('open'); };
  ui.go = function (view, keepMenu) {
    // фильтры действуют в том разделе, где их выбрали
    if (ui.CATS[view] && view !== filterCategory) { clearFilters(); filterCategory = view; if (feeds[view]) feeds[view].filtered = null; }
    ui.view = view;
    ui.clearAsked = false;
    page = 0;
    if (!keepMenu) { ui.menu(); ui.closeMenu(); }
    $('#main').scrollTop = 0;
    ui.render();
    ui.first();
    ui.wantCard = !!ui.CATS[view] && !$('#main .card');
  };

  // ---------- фильтры ----------

  function openFilters() { $('#filters').style.display = 'grid'; drawFilters('show'); }
  ui.closeFilters = function () {
    $('#filters').style.display = 'none';
    ui.redraw();
    ui.focusKey($('#main'), 'filters');
  };
  function drawFilters(focus) {
    var box = $('#filters'), win = el('div', 'win'), category = ui.view;
    var scroll = box.firstChild ? box.firstChild.scrollTop : 0;
    var all = [];
    ui.sourcesFor(category).forEach(function (a) {
      all = all.concat(a.fullCatalog && catalogOf(a).items().length ? catalogOf(a).items() : feed(category).items[a.id] || []);
    });
    all = ui.store.visible(all);
    var group = function (title) { var g = el('div', 'btns'); win.appendChild(el('h2', '', title)); win.appendChild(g); return g; };
    var change = function (key, fn) { return function () { fn(); page = 0; applyFilters(category); drawFilters(key); }; };
    var option = function (parent, key, text, on, fn) { button(parent, key, (on ? '✓ ' : '') + text, on, change(key, fn)); };

    var actions = group('Фильтры');
    button(actions, 'show', 'Показать', false, ui.closeFilters).classList.add('main');
    option(actions, 'reset', '✕ Сбросить', false, function () { filters = {genres: [], year: '', type: '', sort: '', country: ''}; });
    var count = {}, types = {};
    all.forEach(function (i) {
      i.genres.forEach(function (g) { count[g] = (count[g] || 0) + 1; });
      if (i.type) types[i.type] = (types[i.type] || 0) + 1;
    });
    var min = Math.min(20, all.length / 20);
    var genres = group('Жанр (можно несколько)');
    Object.keys(count).filter(function (g) { return count[g] >= min || filters.genres.indexOf(g) !== -1; })
      .sort(function (a, b) { return count[b] - count[a]; })
      .forEach(function (g) {
        var on = filters.genres.indexOf(g) !== -1;
        option(genres, g, g, on, function () { filters.genres = on ? filters.genres.filter(function (x) { return x !== g; }) : filters.genres.concat(g); });
      });
    // страны есть не у всех источников: без них тайтл под этот фильтр не попадает
    if (category === 'doramy') {
      var lands = {};
      all.forEach(function (i) { if (i.country) lands[i.country] = (lands[i.country] || 0) + 1; });
      if (filters.country && !lands[filters.country]) lands[filters.country] = 0;
      var countries = group('Страна');
      [''].concat(Object.keys(lands).sort(function (a, b) { return lands[b] - lands[a]; })).forEach(function (c) {
        option(countries, 'c' + c, c || 'любая', filters.country === c, function () { filters.country = c; });
      });
    }
    var years = group('Год');
    [''].concat(ZP.YEARS).forEach(function (y) { option(years, 'y' + y, y || 'любой', filters.year === y, function () { filters.year = y; }); });
    var kinds = group('Тип');
    [''].concat(Object.keys(types).filter(function (t) { return types[t] >= min; })).forEach(function (t) {
      option(kinds, 't' + t, t || 'любой', filters.type === t, function () { filters.type = t; });
    });
    if (ui.sourcesFor(category).some(function (a) { return a.fullCatalog; })) {
      var sort = group('Сортировка');
      [['', 'сначала новые'], ['rating', 'по рейтингу']].forEach(function (s) { option(sort, 's' + s[0], s[1], filters.sort === s[0], function () { filters.sort = s[0]; }); });
    }
    box.textContent = '';
    box.appendChild(win);
    win.scrollTop = scroll;
    ui.focusKey(win, focus);
  }

  // ---------- PIN ----------

  var typed = '', done = null;
  function askPin(fn) { typed = ''; done = fn; $('#pin').style.display = 'grid'; drawPin('', '1'); }
  ui.closePin = function () { $('#pin').style.display = 'none'; ui.focusKey($('#main'), 'adult'); };
  function drawPin(message, focus) {
    var win = el('div', 'win'), keys = el('div', 'keys');
    win.appendChild(el('h2', '', message || 'Введите PIN'));
    win.appendChild(el('div', 'dots', '●●●●'.slice(0, typed.length)));
    win.appendChild(keys);
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✕'].forEach(function (k) {
      button(keys, k, k, false, function () { if (k === '✕') ui.closePin(); else ui.pressPin(k); });
    });
    $('#pin').textContent = '';
    $('#pin').appendChild(win);
    ui.focusKey(win, focus);
  }
  ui.pressPin = function (k) {
    typed = k === '⌫' ? typed.slice(0, -1) : typed + k;
    if (typed.length < 4) return drawPin('', k);
    if (ui.store.toggleAdult(typed)) { done(); return ui.closePin(); }
    typed = '';
    drawPin('Неверный PIN', '1');
  };
})();
