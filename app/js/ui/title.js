(function () {
  var ZP = window.ZP, ui = ZP.ui, $ = ui.$, el = ui.el, button = ui.button;
  var t = null; // открытая карточка

  // источник-описание (TMDB) даёт карточку, но не видео
  function isInfo(sourceId) { var a = ui.adapter(sourceId); return !!(a && a.info); }
  // где искать видео: для карточки из TMDB — во всех источниках, кроме взрослых
  function videoSources(item, hasInfo) {
    var list = hasInfo ? ui.store.activeSources(ZP.sources()).filter(function (a) { return a.categories.some(function (c) { return c !== 'adult'; }); }) : ui.sourcesFor(item.category);
    return list.filter(function (a) { return !a.info; });
  }

  ui.openTitle = function (item) {
    var refs = item.sources ? item.sources.slice() : [{sourceId: item.sourceId, id: item.id}];
    var info = refs.filter(function (s) { return isInfo(s.sourceId); })[0] || null;
    // из «Похожего» возвращаемся туда же, откуда открыли первую карточку
    t = {item: item, back: t ? t.back : document.activeElement, infoRef: info, sources: refs.filter(function (s) { return !isInfo(s.sourceId); }),
      source: null, info: item, episodes: null, error: '', searching: true, parts: [], page: null, empty: {}, manual: false};
    ui.title = t;
    var preferred = ui.defaultSource(item.category);
    t.sources.sort(function (a, b) { return (b.sourceId === preferred) - (a.sourceId === preferred); });
    $('#detail').style.display = 'block';
    $('#detail').textContent = '';
    if (t.sources.length) select(t.sources[0].sourceId); else draw();
    $('#detail').scrollTop = 0;
    var mine = t;
    // у дорамы описание берётся из каталога, даже если карточка пришла из другого источника
    var described = (info ? Promise.resolve(info) : ui.lookupInfo(item)).then(function (ref) {
      if (!ref || t !== mine) return;
      mine.infoRef = ref;
      return ui.adapter(ref.sourceId).details(ref.id).then(function (d) {
        if (t !== mine) return;
        describe(mine, d);
        mine.info.sources = mine.sources;
        ui.store.markSeen(mine.info);
        draw();
      });
    }).catch(function () { /* описание из списка остаётся */ });
    described.then(function () {
      return ZP.findSources(Object.assign({}, mine.info, {sourceId: mine.item.sourceId}), videoSources(item, !!info));
    }).then(function (found) {
      if (t !== mine) return;
      mine.searching = false;
      mine.sources = mine.sources.concat(found.filter(function (f) { return !mine.sources.some(function (s) { return s.sourceId === f.sourceId; }); }));
      if (!mine.source && mine.sources.length) select(mine.sources[0].sourceId); else { draw(); fallback(mine); }
      // части франшизы во всех разделах, кроме взрослого; у фильмов из каталога описаний франшиза уже есть
      if (item.category === 'adult' || (mine.info.franchise && mine.info.franchise.length)) return;
      return ZP.findFranchise(Object.assign({}, mine.info, {sourceId: mine.item.sourceId}), videoSources(item, !!info)).then(function (parts) {
        if (t !== mine) return;
        mine.parts = ui.store.visible(parts);
        if (mine.parts.length > 1) draw();
      });
    });
  };

  // ключ библиотеки остаётся прежним, меняется только описание
  function describe(card, d) {
    card.info = Object.assign({}, card.item, d, {sourceId: card.item.sourceId, id: card.item.id, sources: card.item.sources,
      title: (ZP.franchiseBase(card.item.title) === card.item.title && /[а-яё]/i.test(d.title) && d.title) || card.item.title,
      // чего нет в каталоге, остаётся из источника
      description: d.description || card.info.description || card.item.description, poster: d.poster || card.item.poster, category: card.item.category});
  }

  function select(sourceId) {
    var mine = t, ref = t.sources.filter(function (s) { return s.sourceId === sourceId; })[0], adapter = ui.adapter(sourceId);
    t.source = sourceId; t.episodes = null; t.error = ''; t.page = null;
    draw();
    if (!adapter) { t.error = 'Источник не загружен'; return draw(); }
    var current = function () { return t === mine && mine.source === sourceId; };
    adapter.details(ref.id).then(function (info) {
      if (!current()) return;
      // описание уже из каталога: от источника берём только то, чего там нет
      if (mine.infoRef) {
        if (!mine.info.description && info.description) { mine.info.description = info.description; draw(); }
        return;
      }
      describe(mine, info);
      mine.info.sources = mine.sources;
      ui.store.markSeen(mine.info);
      draw();
    }, function () { /* описание из списка остаётся */ });
    adapter.episodes(ref.id).then(function (episodes) {
      if (!current()) return;
      mine.episodes = episodes;
      if (!episodes.length) mine.empty[sourceId] = true;
      draw();
      fallback(mine);
    }, function (e) {
      if (!current()) return;
      mine.episodes = [];
      mine.error = e.code === 'CHALLENGE' ? 'Сайт требует проверку браузера — из приложения не открыть'
        : e.code === 'PLAYER' ? 'Плеер этого тайтла привязан к сайту — из приложения не открыть'
        : e.code === 'TRAILER' ? 'Серии ещё не вышли: на сайте только трейлер' : 'Не удалось загрузить серии';
      if (e.code === 'PLAYER' || e.code === 'TRAILER') mine.empty[sourceId] = true;
      draw();
      fallback(mine);
    });
  }

  // у источника нет видео — берём следующий, пока зритель не выбрал источник сам
  function fallback(mine) {
    if (t !== mine || mine.manual || !mine.episodes || mine.episodes.length || (mine.error && !mine.empty[mine.source])) return;
    var next = mine.sources.filter(function (s) { return !mine.empty[s.sourceId]; })[0];
    if (next) select(next.sourceId);
  }

  function lastIndex() {
    var last = ui.store.last(t.info);
    if (!last || !t.episodes) return 0;
    for (var i = 0; i < t.episodes.length; i++) if (t.episodes[i].id === last.episodeId) return i;
    return 0;
  }

  function draw() {
    var d = $('#detail'), info = t.info, eps = t.episodes || [];
    var a = document.activeElement, focus = d.contains(a) ? a.dataset.key : 'play', scroll = d.scrollTop;
    d.textContent = '';
    var top = el('div', 'top'), pic = el('div', 'pic'), text = el('div'), buttons = el('div', 'btns');
    ui.picture(pic, info.poster);
    var last = ui.store.last(info), index = lastIndex();
    var progress = eps.length ? ui.store.progress(info, eps[index]) : null, resume = ZP.resumeAt(progress);
    var none = !t.source;
    button(buttons, 'play', none ? (t.searching ? 'Ищу видео в источниках…' : 'Видео в источниках не найдено') : !t.episodes ? 'Загрузка серий…' : !eps.length ? 'Нет серий' : last && resume ? '▶ ' + eps[index].name + ' с ' + ui.time(resume) : '▶ Смотреть', false, function () {
      if (eps.length) ui.play(info, eps, index, t.source);
    });
    if (info.trailer) button(buttons, 'trailer', '▷ Трейлер', false, function () {
      ui.play(info, [{id: 'trailer', name: 'Трейлер', voices: [{id: 'yt', name: 'YouTube', streams: null, embedUrl: info.trailer}]}], 0, t.source);
    });
    Object.keys(ui.LISTS).forEach(function (k) {
      button(buttons, k, ui.LISTS[k][0] + ' ' + ui.LISTS[k][1], ui.store.has(info, k), function () { ui.store.toggle(info, k); draw(); });
    });
    text.appendChild(el('h1', '', info.title));
    text.appendChild(el('div', 'year', info.originalTitle));
    text.appendChild(el('div', '', [info.year, (info.genres || []).join(', '), info.seriesLabel, info.rating && '★ ' + info.rating + ' / 5', info.age].filter(Boolean).join('  •  ')));
    var soon = ZP.countdown(info);
    if (soon || info.nextEpisode) text.appendChild(el('div', '', soon || 'Следующая: ' + info.nextEpisode));
    text.appendChild(el('div', 'desc', info.description));
    text.appendChild(buttons);
    top.appendChild(pic); top.appendChild(text); d.appendChild(top);

    var sources = el('div', 'btns');
    t.sources.forEach(function (s) {
      var on = s.sourceId === t.source;
      button(sources, 'src' + s.sourceId, (on ? '✓ ' : '') + ui.sourceName(s.sourceId), on, function () { t.manual = true; select(s.sourceId); });
    });
    if (t.sources.length) { d.appendChild(el('h2', '', 'Источник')); d.appendChild(sources); }

    if (t.parts.length > 1) {
      var parts = el('div', 'btns');
      t.parts.forEach(function (part) {
        var on = part.sources.some(function (s) { return t.sources.some(function (o) { return o.sourceId === s.sourceId && String(o.id) === String(s.id); }); });
        button(parts, 'part' + part.sourceId + part.id, (on ? '✓ ' : '') + ZP.partLabel(part) + (part.year ? ' · ' + part.year : ''), on, function () {
          if (!on) ui.openTitle(part);
        });
      });
      d.appendChild(el('h2', '', 'Части')); d.appendChild(parts);
    }

    var current = eps[index];
    if (current && current.voices.length) {
      var voices = el('div', 'btns'), picked = ZP.pickVoice(current.voices, ui.store.voice(info)).index;
      current.voices.forEach(function (v, n) {
        button(voices, 'voice' + n, (n === picked ? '✓ ' : '') + v.name, n === picked, function () { ui.store.setVoice(info, v.id); draw(); });
      });
      d.appendChild(el('h2', '', 'Озвучка')); d.appendChild(voices);
    }
    if (t.error) {
      var err = el('div', 'btns');
      button(err, 'retry', t.error + ' — Повторить', false, function () { select(t.source); });
      d.appendChild(err);
    }
    if (eps.length) d.appendChild(el('h2', '', 'Серии'));
    // длинные сериалы — по 50 серий; открывается та часть, где остановились
    var size = 50, page = t.page === null ? Math.floor(index / size) : t.page;
    if (eps.length > size) {
      var pages = el('div', 'btns');
      var addPage = function (n) {
        button(pages, 'page' + n, (n === page ? '✓ ' : '') + ZP.pageLabel(eps, n, size), n === page, function () { t.page = n; draw(); });
      };
      for (var k = 0; k * size < eps.length; k++) addPage(k);
      d.appendChild(pages);
    }
    var box = el('div', 'eps'), season = null;
    eps.slice(page * size, (page + 1) * size).forEach(function (e, i) {
      var n = page * size + i;
      var x = ui.focusable(el('div', 'ep'), function () { ui.play(info, eps, n, t.source); }), p = el('div', 'pic'), pos = ui.store.progress(info, e);
      ui.picture(p, e.preview);
      if (pos) {
        var bar = el('div', 'bar'), fill = el('i');
        fill.style.width = pos.pct + '%'; bar.appendChild(fill); p.appendChild(bar);
        if (pos.pct > 90) p.appendChild(el('div', 'tag', '✓ просмотрено'));
      }
      x.dataset.key = 'ep' + e.id;
      x.appendChild(p);
      x.appendChild(el('div', '', (e.season && e.season !== season ? e.season + ' сезон · ' : '') + e.name));
      season = e.season;
      box.appendChild(x);
    });
    d.appendChild(box);
    if (t.infoRef) extras(d, info);
    d.scrollTop = scroll;
    ui.focusKey(d, focus);
  }
  // то, что есть только у TMDB
  function extras(d, info) {
    var id = t.infoRef.sourceId;
    if (info.cast && info.cast.length) {
      var people = el('div', 'btns');
      info.cast.forEach(function (c) {
        button(people, 'cast' + c.id, c.name + (c.role ? ' · ' + c.role : ''), false, function () { ui.showPerson(id, c); });
      });
      d.appendChild(el('h2', '', 'В ролях')); d.appendChild(people);
    }
    [['Франшиза', info.franchise], ['Похожее', info.similar]].forEach(function (group) {
      if (!group[1] || !group[1].length) return;
      var row = el('div', 'row');
      ui.tag(id, group[1]).forEach(function (i) { row.appendChild(ui.card(i)); });
      d.appendChild(el('h2', '', group[0])); d.appendChild(row);
    });
  }
  ui.drawTitle = function () { if (t) draw(); };
  ui.closeTitle = function () {
    var back = t.back && t.back.dataset.key;
    t = ui.title = null;
    $('#detail').style.display = 'none';
    ui.render();
    ui.focusKey($('#main'), back);
  };
})();
