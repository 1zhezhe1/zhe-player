(function () {
  var ZP = window.ZP, ui = ZP.ui, $ = ui.$, el = ui.el, button = ui.button;
  var channels = null, failed = false, open = null, timer = 0, limit = 140;
  var cfg = ZP.JELLYFIN;
  ui.jellyfin = cfg && cfg.url && cfg.key ? ZP.jellyfin(cfg, ZP.http) : null;

  function load() {
    failed = false;
    ui.jellyfin.channels().then(function (list) { channels = list; }, function () { failed = true; })
      .then(function () { if (ui.view === 'tv') ui.redraw(); });
  }

  ui.drawTv = function (main) {
    if (failed) {
      var again = el('div', 'btns');
      button(again, 'retry', 'Сервер Jellyfin не отвечает — Повторить', false, function () { load(); ui.redraw(); });
      return main.appendChild(again);
    }
    if (!channels) { load(); return main.appendChild(el('h2', '', 'Загружаю каналы…')); }
    var fav = ui.store.settings().tvFav;
    var list = function (title, items) {
      var grid = el('div', 'btns');
      items.forEach(function (c) {
        var b = button(grid, 'c' + title + c.id, '', false, function () { watch(c); });
        b.classList.add('chan');
        if (c.logo) { var img = el('img'); img.src = c.logo; img.onerror = function () { b.removeChild(img); }; b.appendChild(img); }
        b.appendChild(document.createTextNode((fav[c.name] ? '★ ' : '') + c.name));
      });
      main.appendChild(el('h2', '', title + ': ' + items.length));
      main.appendChild(grid);
    };
    var favs = channels.filter(function (c) { return fav[c.name]; });
    if (favs.length) list('★ Избранное', favs);
    // по 140 плиток: у слабого телевизора сотни логотипов сразу тормозят
    list('Все', channels.slice(0, limit));
    if (channels.length > limit) {
      var more = el('div', 'btns');
      button(more, 'morech', 'Показать ещё (' + (channels.length - limit) + ')', false, function () { limit += 140; ui.redraw(); });
      main.appendChild(more);
    }
  };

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
    var me = open = {back: document.activeElement.dataset.key, player: null, stream: null};
    var fail = function () { msg.textContent = 'Канал сейчас недоступен'; showBar(); };
    var draw = function (focus) {
      bar.textContent = '';
      var fav = ui.store.settings().tvFav[c.name];
      button(bar, 'back', '‹ Назад · ' + c.name, false, ui.closeTv);
      button(bar, 'fav', fav ? '★ В избранном' : '☆ В избранное', false, function () { ui.store.toggleTvFav(c.name); draw('fav'); });
      showBar();
      ui.focusKey(bar, focus);
    };
    msg.textContent = 'Загрузка…';
    draw('back');
    ui.jellyfin.open(c.id).then(function (stream) {
      if (open !== me) return stream.close(); // уже вышли из канала
      me.stream = stream;
      msg.textContent = '';
      me.player = ZP.createPlayer(box);
      me.player.open(stream.url, 0, {onError: fail});
    }).catch(function () { if (open === me) fail(); });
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
    if (open.stream) open.stream.close();
    document.body.removeChild($('#tv'));
    var back = open.back;
    open = null;
    ui.redraw();
    ui.focusKey($('#main'), back);
  };
})();
