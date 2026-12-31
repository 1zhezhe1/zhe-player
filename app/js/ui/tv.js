(function () {
  var ZP = window.ZP, ui = ZP.ui, $ = ui.$, el = ui.el, button = ui.button;
  var channels = null, failed = false, group = 'Все', open = null, timer = 0;

  function load() {
    failed = false;
    ZP.http.getJSON(ZP.BASE_URL + 'channels.json').then(function (list) {
      channels = ZP.readChannels(list);
    }, function () { failed = true; }).then(function () { if (ui.view === 'tv') ui.redraw(); });
  }

  ui.drawTv = function (main) {
    if (failed) {
      var again = el('div', 'btns');
      button(again, 'retry', 'Не удалось загрузить каналы — Повторить', false, function () { load(); ui.redraw(); });
      return main.appendChild(again);
    }
    if (!channels) { load(); return main.appendChild(el('h2', '', 'Загружаю каналы…')); }
    var settings = ui.store.settings();
    var all = channels.filter(function (c) { return settings.adult || c.group !== 'XXX'; });
    var groups = ['Все', '★ Избранное'].concat(Array.from(new Set(all.map(function (c) { return c.group; }))));
    var bar = el('div', 'btns');
    groups.forEach(function (g) { button(bar, 'g' + g, g, g === group, function () { group = g; ui.redraw(); }); });
    main.appendChild(bar);
    var list = function (title, items) {
      var grid = el('div', 'btns');
      items.forEach(function (c) {
        var b = button(grid, 'c' + title + c.name, '', false, function () { watch(c); });
        b.classList.add('chan');
        if (/^https?:/.test(c.logo)) { var img = el('img'); img.src = c.logo; img.onerror = function () { b.removeChild(img); }; b.appendChild(img); }
        b.appendChild(document.createTextNode((settings.tvFav[c.name] ? '★ ' : '') + c.name + (c.variants.length > 1 ? ' · ' + c.variants.length + ' вар.' : '')));
      });
      main.appendChild(el('h2', '', title + ': ' + items.length));
      main.appendChild(grid);
    };
    var fav = all.filter(function (c) { return settings.tvFav[c.name]; });
    if (group === '★ Избранное') return list(group, fav);
    if (group === 'Все' && fav.length) list('★ Избранное', fav);
    // по 140 плиток: у слабого телевизора сотни логотипов сразу тормозят
    var rest = all.filter(function (c) { return group === 'Все' || c.group === group; });
    list(group, rest.slice(0, limit));
    if (rest.length > limit) {
      var more = el('div', 'btns');
      button(more, 'morech', 'Показать ещё (' + (rest.length - limit) + ')', false, function () { limit += 140; ui.redraw(); });
      main.appendChild(more);
    }
  };
  var limit = 140;

  function showBar() {
    var bar = $('#tv .btns');
    bar.style.display = 'flex';
    clearTimeout(timer);
    timer = setTimeout(function () { bar.style.display = 'none'; }, 6000);
  }
  function watch(c) {
    var box = el('div'), bar = el('div', 'btns'), msg = el('div');
    box.id = 'tv'; msg.id = 'msg';
    box.appendChild(bar); box.appendChild(msg);
    document.body.appendChild(box);
    var saved = ui.store.settings().tvVariant[c.name];
    var cur = c.variants.filter(function (v) { return v.url === saved; })[0] || c.variants[0];
    open = {back: document.activeElement.dataset.key, player: null};
    var stop = function () {
      if (open.player) open.player.close();
      open.player = null;
    };
    var play = function () {
      stop();
      msg.textContent = '';
      if (cur.embed) {
        // пульт остаётся у приложения: чужой плеер фокус не получает
        var frame = el('iframe');
        frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
        frame.allow = 'autoplay; fullscreen; encrypted-media';
        frame.tabIndex = -1;
        frame.src = cur.url;
        box.insertBefore(frame, box.firstChild);
        open.player = {close: function () { box.removeChild(frame); }};
        return;
      }
      open.player = ZP.createPlayer(box);
      open.player.open(cur.url, 0, {onError: function () {
        msg.textContent = 'Канал сейчас недоступен' + (c.variants.length > 1 ? ' — попробуйте другой вариант' : '');
        showBar();
      }});
    };
    var draw = function (focus) {
      bar.textContent = '';
      var fav = ui.store.settings().tvFav[c.name];
      button(bar, 'back', '‹ Назад · ' + c.name, false, ui.closeTv);
      button(bar, 'fav', fav ? '★ В избранном' : '☆ В избранное', false, function () { ui.store.toggleTvFav(c.name); draw('fav'); });
      if (c.variants.length > 1) c.variants.forEach(function (v, n) {
        button(bar, 'v' + n, v.label, v === cur, function () { cur = v; ui.store.setTvVariant(c.name, v.url); play(); draw('v' + n); });
      });
      showBar();
      ui.focusKey(bar, focus);
    };
    if (cur) play(); else msg.textContent = 'Ссылка на трансляцию ещё не добавлена';
    draw('back');
  }
  ui.tvKey = function (name) {
    if (!open) return false;
    var hidden = $('#tv .btns').style.display === 'none';
    showBar();
    if (name === 'back' || name === 'stop') ui.closeTv();
    else if (hidden) ui.focusKey($('#tv'), 'back');
    else if (name === 'ok') document.activeElement.click();
    else if (name === 'left' || name === 'right' || name === 'up' || name === 'down') ZP.focus.move($('#tv .btns'), name);
    return true;
  };
  ui.closeTv = function () {
    if (!open) return;
    if (open.player) open.player.close();
    document.body.removeChild($('#tv'));
    var back = open.back;
    open = null;
    ui.redraw();
    ui.focusKey($('#main'), back);
  };
})();
