(function () {
  var ZP = window.ZP, ui = ZP.ui, $ = ui.$, el = ui.el, button = ui.button;
  var t = null; // открытая карточка

  ui.openTitle = function (item) {
    t = {item: item, back: document.activeElement, sources: item.sources ? item.sources.slice() : [{sourceId: item.sourceId, id: item.id}], source: null, info: item, episodes: null, error: ''};
    ui.title = t;
    var preferred = ui.defaultSource(item.category);
    t.sources.sort(function (a, b) { return (b.sourceId === preferred) - (a.sourceId === preferred); });
    $('#detail').style.display = 'block';
    select(t.sources[0].sourceId);
    var mine = t;
    ZP.findSources(item, ui.sourcesFor(item.category)).then(function (found) {
      var added = found.filter(function (f) { return !mine.sources.some(function (s) { return s.sourceId === f.sourceId; }); });
      if (t !== mine || !added.length) return;
      mine.sources = mine.sources.concat(added);
      draw();
    });
  };

  function select(sourceId) {
    var mine = t, ref = t.sources.filter(function (s) { return s.sourceId === sourceId; })[0], adapter = ui.adapter(sourceId);
    t.source = sourceId; t.episodes = null; t.error = '';
    draw();
    if (!adapter) { t.error = 'Источник не загружен'; return draw(); }
    var current = function () { return t === mine && mine.source === sourceId; };
    adapter.details(ref.id).then(function (info) {
      if (!current()) return;
      // ключ библиотеки остаётся прежним, меняется только описание
      mine.info = Object.assign({}, mine.item, info, {sourceId: mine.item.sourceId, id: mine.item.id, sources: mine.sources,
        title: info.title || mine.item.title, poster: info.poster || mine.item.poster, category: mine.item.category});
      ui.store.markSeen(mine.info);
      draw();
    }, function () { /* описание из списка остаётся */ });
    adapter.episodes(ref.id).then(function (episodes) {
      if (!current()) return;
      mine.episodes = episodes;
      draw();
    }, function (e) {
      if (!current()) return;
      mine.episodes = [];
      mine.error = e.code === 'CHALLENGE' ? 'Сайт требует проверку браузера — из приложения не открыть' : 'Не удалось загрузить серии';
      draw();
    });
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
    button(buttons, 'play', !t.episodes ? 'Загрузка серий…' : !eps.length ? 'Нет серий' : last && resume ? '▶ ' + eps[index].name + ' с ' + ui.time(resume) : '▶ Смотреть', false, function () {
      if (eps.length) ui.play(info, eps, index, t.source);
    });
    Object.keys(ui.LISTS).forEach(function (k) {
      button(buttons, k, ui.LISTS[k][0] + ' ' + ui.LISTS[k][1], ui.store.has(info, k), function () { ui.store.toggle(info, k); draw(); });
    });
    text.appendChild(el('h1', '', info.title));
    text.appendChild(el('div', 'year', info.originalTitle));
    text.appendChild(el('div', '', [info.year, (info.genres || []).join(', '), info.seriesLabel, info.rating && '★ ' + info.rating + ' / 5'].filter(Boolean).join('  •  ')));
    text.appendChild(el('div', 'desc', info.description));
    text.appendChild(buttons);
    top.appendChild(pic); top.appendChild(text); d.appendChild(top);

    var sources = el('div', 'btns');
    t.sources.forEach(function (s) {
      var on = s.sourceId === t.source;
      button(sources, 'src' + s.sourceId, (on ? '✓ ' : '') + ui.sourceName(s.sourceId), on, function () { select(s.sourceId); });
    });
    d.appendChild(el('h2', '', 'Источник')); d.appendChild(sources);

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
    d.appendChild(el('h2', '', 'Серии'));
    var box = el('div', 'eps'), season = null;
    eps.forEach(function (e, n) {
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
    d.scrollTop = scroll;
    ui.focusKey(d, focus);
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
