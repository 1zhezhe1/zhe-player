(function () {
  var ZP = window.ZP, ui = ZP.ui, $ = ui.$;

  function exit() { if (window.tizen) window.tizen.application.getCurrentApplication().exit(); }

  function move(name) {
    var a = document.activeElement, rail = $('#rail');
    var scope = $('#pin').style.display === 'grid' ? $('#pin .win') : $('#filters').style.display === 'grid' ? $('#filters .win')
      : ui.title ? $('#detail') : rail.classList.contains('open') ? rail : $('#main');
    if (!scope.contains(a)) {
      var f = scope.querySelector('.f');
      if (f) f.focus(); else if (name === 'left') ui.openMenu();
      return;
    }
    var moved = ZP.focus.move(scope, name);
    if (scope === $('#main')) {
      var grid = $('#main .grid');
      if (moved && grid && Array.prototype.slice.call(grid.children, -14).indexOf(document.activeElement) !== -1) ui.more();
      else if (!moved && name === 'left') ui.openMenu();
      else if (!moved && name === 'up') scope.scrollTop = 0;
    } else if (!moved && scope === rail && name === 'right') {
      ui.closeMenu();
      if (ui.lastFocus && document.body.contains(ui.lastFocus)) ui.lastFocus.focus(); else ui.first();
    } else if (!moved && name === 'up') scope.scrollTop = 0;
  }

  function back() {
    if ($('#pin').style.display === 'grid') ui.closePin();
    else if ($('#filters').style.display === 'grid') ui.closeFilters();
    else if (ui.title) ui.closeTitle();
    else if ($('#rail').classList.contains('open')) { ui.closeMenu(); ui.first(); }
    else if (ui.HIDDEN.indexOf(ui.view) !== -1) { var k = ui.view; ui.go('settings', true); ui.focusKey($('#main'), k); }
    else if (ui.view !== 'anime') ui.go('anime');
    else exit();
  }

  document.addEventListener('keydown', function (ev) {
    var typing = ev.target.tagName === 'INPUT';
    var digit = ZP.digit(ev.keyCode);
    if ($('#pin').style.display === 'grid' && digit) { ev.preventDefault(); return ui.pressPin(digit); }
    var name = ZP.keyName(ev.keyCode);
    if (!name) return;
    // в поле ввода стрелки и Backspace принадлежат тексту
    if (typing && (ev.keyCode === 8 || (name === 'left' && ev.target.selectionStart > 0) || (name === 'right' && ev.target.selectionStart < ev.target.value.length))) return;
    ev.preventDefault();
    ui.wantCard = false;
    if (ui.playerKey(name) || ui.tvKey(name)) return;
    if (name === 'back') back();
    else if (name === 'ok') { if (document.activeElement.click) document.activeElement.click(); }
    else if (name === 'left' || name === 'right' || name === 'up' || name === 'down') move(name);
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) ui.suspend(); });

  // метка «новые серии» у избранного и «Смотрю», по одному
  function checkNew() {
    ui.store.list('fav').concat(ui.store.list('watching')).reduce(function (chain, item) {
      var adapter = ui.adapter(item.sourceId);
      if (!adapter) return chain;
      return chain.then(function () {
        return adapter.details(item.id).then(function (info) {
          if (info.seriesLabel) item.seriesLabel = info.seriesLabel;
        }, function () {});
      });
    }, Promise.resolve()).then(function () { if (!ui.title && ui.CATS[ui.view]) ui.redraw(); });
  }

  ZP.registerKeys();
  ui.menu();
  $('#main').textContent = 'Загружаю источники…';
  ZP.http.getJSON(ZP.ADAPTERS_URL + 'adult-tags.json').then(ui.store.setTags, function () {});
  ZP.loadAdapters(ZP.ADAPTERS_URL).then(function () {
    ui.go('anime');
    checkNew();
  }, function () {
    var main = $('#main');
    main.textContent = '';
    var box = ui.el('div', 'btns');
    ui.button(box, 'reload', 'Не удалось загрузить источники — Повторить', false, function () { location.reload(); });
    main.appendChild(box);
    ui.first();
  });
})();
