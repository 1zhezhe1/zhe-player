(function () {
  var ZP = window.ZP, ui = ZP.ui, $ = ui.$, el = ui.el, button = ui.button;
  var p = null; // открытый плеер
  var asked = 0;

  ui.play = function (item, episodes, index, sourceId) {
    if (p) ui.closePlayer(true);
    var episode = episodes[index];
    if (!episode || !episode.voices.length) return;
    // некоторые источники отдают адрес плеера только со страницы самой серии
    var mine = ++asked, title = ui.title;
    if (episode.resolve) {
      var current = function () { return mine === asked && ui.title === title; };
      var fail = function () { if (current()) { title.error = 'Не удалось открыть серию'; ui.drawTitle(); } };
      return episode.resolve().then(function (voices) {
        if (!voices.length) return fail();
        episode.voices = voices;
        delete episode.resolve;
        if (current()) ui.play(item, episodes, index, sourceId);
      }, fail);
    }
    var voice = episode.voices[ZP.pickVoice(episode.voices, ui.store.voice(item)).index];
    var box = $('#player');
    box.textContent = '';
    box.style.display = 'block';
    p = {item: item, episodes: episodes, index: index, sourceId: sourceId, episode: episode, voice: voice, saved: 0, skip: null, thumbs: []};
    ['hint', 'skip', 'msg', 'thumb'].forEach(function (id) { var e = el('div'); e.id = id; box.appendChild(e); });
    var bar = el('div', 'btns'); bar.id = 'playerbar'; box.appendChild(bar);
    hint(item.title + ' — ' + episode.name + (voice.streams ? '  ·  ← → 10 сек  ·  OK пауза  ·  ▲ качество и озвучка' : '  ·  OK — управление плеером  ·  Back — выход'));
    var resume = ZP.resumeAt(ui.store.progress(item, episode));
    if (!voice.streams) return embed(box, voice, resume);

    p.backend = ZP.createPlayer(box);
    var preferred = ui.storage.getItem('zp.quality');
    p.stream = ZP.pickStream(voice.streams, preferred);
    p.tried = 0;
    open(resume);
    if (episode.thumbnails) ZP.http.getText(episode.thumbnails).then(function (text) {
      if (p && p.episode === episode) p.thumbs = ZP.parseVtt(text, episode.thumbnails);
    }, function () {});
  };

  function open(start) {
    var mine = p;
    p.backend.open(p.voice.streams[p.stream].url, start, {
      onTime: function (time, duration) {
        if (p !== mine) return;
        p.skip = ZP.skipTarget(p.episode.skip, time);
        var skip = $('#skip');
        skip.textContent = 'OK — пропустить';
        skip.style.display = p.skip ? 'block' : 'none';
        if (Math.abs(time - p.saved) >= 5) { p.saved = time; ui.store.saveProgress(p.item, p.episode, time, duration); }
      },
      onEnd: function () {
        if (p !== mine) return;
        save();
        if (p.index + 1 < p.episodes.length) ui.play(p.item, p.episodes, p.index + 1, p.sourceId); else ui.closePlayer();
      },
      onError: function () {
        if (p !== mine) return;
        p.tried++;
        if (p.tried < p.voice.streams.length) { p.stream = (p.stream + 1) % p.voice.streams.length; open(start); }
        else { $('#msg').textContent = 'Видео не открылось. Back — назад'; }
      }
    });
  }

  function embed(box, voice, resume) {
    var frame = el('iframe');
    // чужой плеер: без навигации верхнего окна и без всплывающих окон
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.allow = 'autoplay; fullscreen; encrypted-media';
    var url = new URL(voice.embedUrl);
    if (/kodik/.test(url.hostname) && resume) url.searchParams.set('start_from', Math.floor(resume));
    frame.src = url.href;
    box.insertBefore(frame, box.firstChild);
    p.frame = frame;
    ui.store.markStarted(p.item, p.episode);
    var episode = p.episode, item = p.item;
    p.onMessage = function (event) {
      var time = ZP.playerTime(event, voice.embedUrl);
      if (time === null || event.source !== frame.contentWindow) return;
      // Kodik не сообщает длительность в этом событии: берём типичные 24 минуты для процента
      if (Math.abs(time - (p ? p.saved : 0)) >= 5) { p.saved = time; ui.store.saveProgress(item, episode, time, Math.max(1440, time / 0.8)); }
    };
    window.addEventListener('message', p.onMessage);
  }

  function hint(text) {
    var h = $('#hint');
    h.textContent = text;
    h.style.display = 'block';
    clearTimeout(ui.hintTimer);
    ui.hintTimer = setTimeout(function () { h.style.display = 'none'; }, 5000);
  }
  function save() { if (p && p.backend) ui.store.saveProgress(p.item, p.episode, p.backend.time(), p.backend.duration()); }

  function showBar() {
    var bar = $('#playerbar');
    bar.textContent = '';
    bar.style.display = 'flex';
    p.voice.streams.forEach(function (s, n) {
      button(bar, 'q' + n, s.quality, n === p.stream, function () {
        var at = p.backend.time();
        ui.storage.setItem('zp.quality', s.quality);
        p.stream = n; p.tried = 0; hideBar(); open(at);
      });
    });
    if (p.episode.voices.length > 1) p.episode.voices.forEach(function (v, n) {
      button(bar, 'v' + n, v.name, v === p.voice, function () {
        ui.store.setVoice(p.item, v.id);
        save();
        ui.play(p.item, p.episodes, p.index, p.sourceId);
      });
    });
    ui.focusKey(bar, 'q' + p.stream);
  }
  function hideBar() { var bar = $('#playerbar'); bar.style.display = 'none'; bar.textContent = ''; }

  function seek(delta) {
    var to = p.backend.time() + delta;
    p.backend.seek(to);
    var t = p.thumbs.filter(function (x) { return to >= x.start && to < x.end; })[0], box = $('#thumb');
    var m = t && t.url.match(/^(.*)#xywh=(\d+),(\d+),(\d+),(\d+)$/);
    if (!m) return;
    box.style.display = 'block';
    box.style.width = m[4] + 'px'; box.style.height = m[5] + 'px';
    ui.picture(box, m[1]);
    box.style.backgroundPosition = '-' + m[2] + 'px -' + m[3] + 'px';
    clearTimeout(ui.thumbTimer);
    ui.thumbTimer = setTimeout(function () { box.style.display = 'none'; }, 1500);
  }

  // true — клавиша обработана
  ui.playerKey = function (name) {
    if (!p) return false;
    var bar = $('#playerbar');
    if (name === 'back') { if (bar.style.display === 'flex') hideBar(); else ui.closePlayer(); return true; }
    // чужой плеер: фокус отдаётся ему только по OK, чтобы Back сначала работал у приложения
    if (!p.backend) { if (name === 'ok') p.frame.focus(); return true; }
    if (bar.style.display === 'flex') {
      if (name === 'ok') document.activeElement.click();
      else if (name === 'down') hideBar();
      else if (name === 'left' || name === 'right') ZP.focus.move(bar, name);
      return true;
    }
    if (name === 'ok') { if (p.skip) p.backend.seek(p.skip); else p.backend.toggle(); }
    else if (name === 'playpause') p.backend.toggle();
    else if (name === 'play') p.backend.play();
    else if (name === 'pause') p.backend.pause();
    else if (name === 'stop') ui.closePlayer();
    else if (name === 'left' || name === 'rw') seek(name === 'rw' ? -30 : -10);
    else if (name === 'right' || name === 'ff') seek(name === 'ff' ? 30 : 10);
    else if (name === 'up') showBar();
    return true;
  };

  ui.closePlayer = function (replacing) {
    if (!p) return;
    save();
    if (p.backend) p.backend.close();
    if (p.onMessage) window.removeEventListener('message', p.onMessage);
    p = null;
    $('#player').textContent = '';
    $('#player').style.display = 'none';
    if (!replacing) ui.drawTitle();
  };
  ui.suspend = function () { if (p && p.backend) { save(); p.backend.pause(); } };
})();
