(function () {
  var root = typeof window === 'object' && window ? window : global;
  var ZP = root.ZP = root.ZP || {};
  var KEYS = {37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok', 10009: 'back', 27: 'back', 8: 'back',
    10252: 'playpause', 415: 'play', 19: 'pause', 413: 'stop', 417: 'ff', 412: 'rw'};

  ZP.keyName = function (code) { return KEYS[code] || null; };
  ZP.digit = function (code) { return code >= 48 && code <= 57 ? String(code - 48) : null; };
  ZP.registerKeys = function () {
    if (typeof tizen === 'undefined') return;
    ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind',
      '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].forEach(function (k) {
      try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* клавиши нет на этом пульте */ }
    });
  };

  ZP.pickNext = function (rects, current, dir) {
    var c = rects[current], horizontal = dir === 'left' || dir === 'right', sign = dir === 'left' || dir === 'up' ? -1 : 1;
    var best = -1, score = Infinity;
    rects.forEach(function (r, i) {
      if (i === current) return;
      var dx = r.x + r.width / 2 - c.x - c.width / 2, dy = r.y + r.height / 2 - c.y - c.height / 2;
      var main = (horizontal ? dx : dy) * sign, side = Math.abs(horizontal ? dy : dx);
      if (main <= 5 || (horizontal && side > c.height / 2)) return;
      var s = horizontal ? main : main * 4 + side;
      if (s < score) { score = s; best = i; }
    });
    return best;
  };

  // фокус на соседний элемент .f внутри scope; false — двигаться некуда
  ZP.focus = {
    move: function (scope, dir) {
      var list = Array.prototype.slice.call(scope.querySelectorAll('.f')), at = list.indexOf(document.activeElement);
      if (at === -1) {
        if (list[0]) list[0].focus();
        return !!list[0];
      }
      var next = ZP.pickNext(list.map(function (e) { return e.getBoundingClientRect(); }), at, dir);
      if (next === -1) return false;
      list[next].focus({preventScroll: true});
      list[next].scrollIntoView({block: 'nearest', inline: 'nearest'});
      return true;
    }
  };

  if (typeof module === 'object') module.exports = ZP;
})();
