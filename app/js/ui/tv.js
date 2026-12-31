(function () {
  var ZP = window.ZP, ui = ZP.ui, $ = ui.$, el = ui.el, button = ui.button;
  var channels = null, failed = false, group = 'Все', open = null, timer = 0, query = '', typing = false;

  function load() {
    failed = false;
    // адрес плейлиста — в playlist-key.js, в репозиторий он не попадает
    ZP.http.getText(ZP.PLAYLIST.m3u).then(function (text) {
      channels = ZP.groupChannels(ZP.parseM3U(text));
      if (!channels.length) failed = true;
      else loadGuide();
    }, function () { failed = true; }).then(function () { if (ui.view === 'tv') ui.redraw(); });
  }

  var guide = {}, guideAt = 0;
  // программа приходит позже каналов и не задерживает их; обновляется раз в 6 часов
  function loadGuide() {
    if (!ZP.PLAYLIST.epg || Date.now() - guideAt < 6 * 3600000) return;
    guideAt = Date.now();
    ZP.http.getText(ZP.PLAYLIST.epg, 120000).then(function (xml) {
      return ZP.parseEPG(xml, Date.now());
    }).then(function (parsed) {
      guide = parsed;
      if (ui.view === 'tv' && !open) ui.refresh();
    }).catch(function () { guideAt = 0; });
  }
  var clock = function (t) { return new Date(t).toTimeString().slice(0, 5); };
  function airText(c, id) {
    var a = ZP.onAir(guide[id || c.id], Date.now());
    return [a.now ? 'Сейчас: ' + a.now.title + ' (до ' + clock(a.now.stop) + ')' : '', a.next ? 'Далее в ' + clock(a.next.start) + ': ' + a.next.title : ''].filter(Boolean).join(' · ');
  }

  ui.drawTv = function (main) {
    if (failed) {
      var again = el('div', 'btns');
      button(again, 'retry', 'Не удалось загрузить каналы — Повторить', false, function () { load(); ui.redraw(); });
      return main.appendChild(again);
    }
    if (!channels) { load(); return main.appendChild(el('h2', '', 'Загружаю каналы…')); }
    loadGuide();
    var settings = ui.store.settings();
    var all = channels.filter(function (c) { return settings.adult || !ZP.isAdultChannel(c, ui.store.isAdult); });
    var groups = ['Все', '★ Избранное'].concat(Array.from(new Set(all.map(function (c) { return c.group; }))).sort());
    // поле и клавиатура появляются только по кнопке: иначе они всплывают, когда просто идёшь мимо
    var find = el('div', 'btns');
    main.appendChild(find);
    if (typing) {
      var input = ui.focusable(el('input', 'btn'), function () {
        query = input.value; typing = false; ui.redraw(); ui.focusKey($('#main'), 'tvfind');
      });
      input.value = query;
      input.placeholder = 'Название канала и Enter';
      input.dataset.key = 'tvquery';
      input.style.width = '30rem';
      // «Готово» на клавиатуре телевизора
      input.onkeydown = function (ev) { if (ev.keyCode === 65376) input.click(); };
      find.appendChild(input);
    } else {
      button(find, 'tvfind', query ? '⌕ ' + query : '⌕ Поиск канала', false, function () {
        typing = true; ui.redraw(); ui.focusKey($('#main'), 'tvquery');
      });
      if (query) button(find, 'tvclear', '✕ Показать все', false, function () { query = ''; ui.redraw(); ui.focusKey($('#main'), 'tvfind'); });
    }
    var bar = el('div', 'btns');
    groups.forEach(function (g) { button(bar, 'g' + g, g, g === group, function () { group = g; ui.redraw(); }); });
    main.appendChild(bar);
    var list = function (title, items) {
      var grid = el('div', 'btns');
      items.forEach(function (c) {
        var b = button(grid, 'c' + title + c.name, '', false, function () { watch(c); });
        b.classList.add('chan');
        if (/^https?:/.test(c.logo)) { var img = el('img'); img.onerror = function () { b.removeChild(img); }; b.appendChild(img); ui.lazy(img, function () { img.src = c.logo; }); }
        b.appendChild(document.createTextNode((settings.tvFav[c.name] ? '★ ' : '') + c.name + (c.variants.length > 1 ? ' · ' + c.variants.length + ' вар.' : '')));
        var air = ZP.onAir(guide[c.id], Date.now()).now;
        if (air) b.appendChild(el('span', 'air', air.title));
      });
      main.appendChild(el('h2', '', title + ': ' + items.length));
      main.appendChild(grid);
    };
    // поиск идёт по всем группам
    if (query.trim()) return list('Найдено', ZP.findChannels(all, query));
    var fav = all.filter(function (c) { return settings.tvFav[c.name]; });
    if (group === '★ Избранное') return list(group, fav);
    if (group === 'Все' && fav.length) list('★ Избранное', fav);
    list(group, all.filter(function (c) { return group === 'Все' || c.group === group; }));
  };

  function showBar() {
    var bar = $('#tv .btns');
    var air = $('#tv .epg');
    bar.style.display = 'flex';
    air.style.display = air.textContent ? 'block' : 'none';
    clearTimeout(timer);
    timer = setTimeout(function () { bar.style.display = 'none'; air.style.display = 'none'; }, 6000);
  }
  function watch(c) {
    var box = el('div'), bar = el('div', 'btns'), msg = el('div');
    box.id = 'tv'; msg.id = 'msg';
    box.appendChild(bar); box.appendChild(msg);
    box.appendChild(el('div', 'epg', airText(c)));
    document.body.appendChild(box);
    var saved = ui.store.settings().tvVariant[c.name];
    var cur = c.variants.filter(function (v) { return v.url === saved; })[0] || c.variants[0];
    open = {back: document.activeElement.dataset.key, player: null};
    var watchdog = null, me = open;
    var play = function () {
      if (open.player) open.player.close();
      if (watchdog) watchdog.stop();
      watchdog = me.watchdog = ZP.stallWatch(function () {
        var next = ZP.lowerVariant(c, cur);
        if (open !== me || !next) return;
        cur = next; // выбор вручную не перезаписываем: в другой раз начнём с него
        play();
        draw('back');
        msg.textContent = 'Слабая связь — качество: ' + cur.label;
      });
      msg.textContent = '';
      $('#tv .epg').textContent = airText(c, cur.id); // у каждого сдвига своя программа
      open.player = ZP.createPlayer(box);
      open.player.open(cur.url, 0, {onBuffer: watchdog, onError: function () {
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
    play();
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
    open.player.close();
    if (open.watchdog) open.watchdog.stop();
    document.body.removeChild($('#tv'));
    var back = open.back;
    open = null;
    ui.redraw();
    ui.focusKey($('#main'), back);
  };
})();
