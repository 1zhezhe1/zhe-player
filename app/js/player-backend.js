// AVPlay на телевизоре, <video> в браузере. Время в секундах.
(function () {
  var ZP = window.ZP;

  ZP.createPlayer = function (container) {
    var av = window.webapis && window.webapis.avplay;
    var node = document.createElement(av ? 'object' : 'video');
    if (av) node.type = 'application/avplayer';
    container.insertBefore(node, container.firstChild);
    var time = 0, duration = 0, playing = false;

    if (!av) {
      var cb = {};
      node.ontimeupdate = function () { if (cb.onTime && node.duration) cb.onTime(node.currentTime, node.duration); };
      node.onended = function () { if (cb.onEnd) cb.onEnd(); };
      node.onwaiting = function () { if (cb.onBuffer) cb.onBuffer(true); };
      node.onplaying = function () { if (cb.onBuffer) cb.onBuffer(false); };
      node.onerror = function () { if (cb.onError) cb.onError(); };
      return {
        open: function (url, start, callbacks) {
          cb = callbacks;
          node.src = url;
          node.onloadedmetadata = function () { if (start) node.currentTime = start; node.play(); };
        },
        play: function () { node.play(); },
        pause: function () { node.pause(); },
        toggle: function () { if (node.paused) node.play(); else node.pause(); },
        seek: function (sec) { node.currentTime = Math.max(0, sec); },
        time: function () { return node.currentTime; },
        duration: function () { return node.duration || 0; },
        close: function () { cb = {}; node.onerror = null; node.pause(); node.removeAttribute('src'); node.load(); if (node.parentNode) node.parentNode.removeChild(node); }
      };
    }

    var stop = function () { try { av.stop(); av.close(); } catch (e) { /* уже закрыт */ } };
    var api = {
      open: function (url, start, callbacks) {
        stop(); time = start || 0;
        var fail = function () { if (callbacks.onError) callbacks.onError(); };
        try {
          av.open(url);
          av.setDisplayRect(0, 0, 1920, 1080);
          av.setListener({
            onbufferingstart: function () { if (callbacks.onBuffer) callbacks.onBuffer(true); },
            onbufferingcomplete: function () { if (callbacks.onBuffer) callbacks.onBuffer(false); },
            oncurrentplaytime: function (ms) { time = ms / 1000; if (callbacks.onTime && duration) callbacks.onTime(time, duration); },
            onstreamcompleted: function () { if (callbacks.onEnd) callbacks.onEnd(); },
            onerror: fail
          });
          av.prepareAsync(function () {
            duration = av.getDuration() / 1000;
            if (start) av.seekTo(start * 1000);
            av.play(); playing = true;
          }, fail);
        } catch (e) { fail(); }
      },
      play: function () { try { av.play(); playing = true; } catch (e) { /* ещё не готов */ } },
      pause: function () { try { av.pause(); playing = false; } catch (e) { /* ещё не готов */ } },
      toggle: function () { if (playing) api.pause(); else api.play(); },
      seek: function (sec) { time = Math.max(0, Math.min(sec, duration || sec)); try { av.seekTo(Math.floor(time * 1000)); } catch (e) { /* ещё не готов */ } },
      time: function () { return time; },
      duration: function () { return duration; },
      close: function () { stop(); if (node.parentNode) node.parentNode.removeChild(node); }
    };
    return api;
  };
})();
