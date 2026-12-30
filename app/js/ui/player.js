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
    hint(item.title + ' — ' + episode.name + (voice.streams ? '  ·  ← → 10 сек  ·  OK пауза' : '') + '  ·  ▲▼ меню и серии  ·  Back — выход');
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

  // Пульт всегда остаётся у приложения: чужой плеер фокус не получает, иначе не сработают Back и меню
  function embed(box, voice, resume) {
    var frame = el('iframe');
    // чужой плеер: без навигации верхнего окна и без всплывающих окон
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.allow = 'autoplay; fullscreen; encrypted-media';
    frame.tabIndex = -1;
    var url = new URL(voice.embedUrl);
    url.searchParams.set('autoplay', '1');
    if (/youtube/.test(url.hostname)) url.searchParams.set('enablejsapi', '1');
    if (/kodik/.test(url.hostname) && resume) url.searchParams.set('start_from', Math.floor(resume));
    frame.src = url.href;
    box.insertBefore(frame, box.firstChild);
    p.frame = frame;
    p.playing = true;
    p.time = resume || 0;
    if (p.episode.id !== 'trailer') ui.store.markStarted(p.item, p.episode);
    var episode = p.episode, item = p.item;
    p.onMessage = function (event) {
      var time = ZP.playerTime(event, voice.embedUrl);
      if (time === null || !p || event.source !== frame.contentWindow) return;
      p.time = time;
      // Kodik не сообщает длительность в этом событии: берём типичные 24 минуты для процента
      if (Math.abs(time - p.saved) >= 5) { p.saved = time; ui.store.saveProgress(item, episode, time, Math.max(1440, time / 0.8)); }
    };
    window.addEventListener('message', p.onMessage);
  }
  // чужой плеер может сам забрать фокус после загрузки: возвращаем его приложению
  window.addEventListener('blur', function () {
    setTimeout(function () { if (p && p.frame && document.activeElement === p.frame) { p.frame.blur(); window.focus(); } }, 0);
  });

  function send(method, seconds) {
    var msg = ZP.playerCommand(p.voice.embedUrl, method, seconds);
    if (!msg) return hint('Этот плеер не принимает команды пульта');
    p.frame.contentWindow.postMessage(msg, new URL(p.voice.embedUrl).origin);
  }
  // пауза и перемотка одинаково для своего и чужого плеера
  function toggle(play) {
    if (p.backend) return play === undefined ? p.backend.toggle() : play ? p.backend.play() : p.backend.pause();
    p.playing = play === undefined ? !p.playing : play;
    send(p.playing ? 'play' : 'pause');
  }
  function jump(delta) {
    if (p.backend) return seek(delta);
    p.time = Math.max(0, p.time + delta);
    send('seek', p.time);
  }

  function hint(text) {
    var h = $('#hint');
    h.textContent = text;
    h.style.display = 'block';
    clearTimeout(ui.hintTimer);
    ui.hintTimer = setTimeout(function () { h.style.display = 'none'; }, 5000);
  }
  function save() { if (p && p.backend) ui.store.saveProgress(p.item, p.episode, p.backend.time(), p.backend.duration()); }

  function go(index) { save(); ui.play(p.item, p.episodes, index, p.sourceId); }

  // меню поверх видео: управление, качество и озвучка, ниже лента серий
  function showBar() {
    var bar = $('#playerbar'), list = p.episodes, at = p.index;
    bar.textContent = '';
    bar.style.display = 'block';
    var controls = el('div', 'btns'), row = el('div', 'eprow'), current;
    bar.appendChild(controls);
    if (at > 0) button(controls, 'prev', '⏮', false, function () { go(at - 1); });
    button(controls, 'toggle', '⏯', false, function () { toggle(); });
    if (at + 1 < list.length) button(controls, 'next', '⏭', false, function () { go(at + 1); });
    (p.voice.streams || []).forEach(function (s, n) {
      button(controls, 'q' + n, s.quality, n === p.stream, function () {
        var time = p.backend.time();
        ui.storage.setItem('zp.quality', s.quality);
        p.stream = n; p.tried = 0; hideBar(); open(time);
      });
    });
    if (p.episode.voices.length > 1) p.episode.voices.forEach(function (v) {
      button(controls, 'v:' + v.id, v.name, v === p.voice, function () { ui.store.setVoice(p.item, v.id); go(at); });
    });
    if (list.length > 1) {
      var season = ZP.seasonOf(p.item.title, p.episode.season);
      bar.appendChild(el('h3', '', 'Серии' + (season ? ' · ' + season : '')));
      var fill = function (from, to) {
        row.textContent = '';
        list.slice(from, to).forEach(function (e, i) {
          var n = from + i;
          var card = ui.focusable(el('div', n === at ? 'ep on' : 'ep'), function () { go(n); }), pic = el('div', 'pic');
          ui.picture(pic, e.preview);
          card.appendChild(pic);
          card.appendChild(el('div', '', (n === at + 1 ? 'Далее: ' : '') + e.name));
          row.appendChild(card);
          if (n === Math.min(at + 1, list.length - 1)) current = card;
        });
      };
      // переход по 50 серий в длинных сериалах
      if (list.length > 50) {
        var pages = el('div', 'btns');
        var addPage = function (k) {
          button(pages, 'page' + k, ZP.pageLabel(list, k, 50), false, function () {
            fill(k * 50, (k + 1) * 50);
            row.firstChild.focus();
            row.firstChild.scrollIntoView({block: 'nearest', inline: 'start'});
          });
        };
        for (var k = 0; k * 50 < list.length; k++) addPage(k);
        bar.appendChild(pages);
      }
      bar.appendChild(row);
      // с предыдущей: вперёд по списку лежат следующие
      fill(Math.max(0, at - 1), at + 13);
    }
    var focus = current || controls.firstChild;
    focus.focus();
    focus.scrollIntoView({block: 'nearest', inline: 'nearest'});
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
    var bar = $('#playerbar'), open = bar.style.display === 'block';
    if (name === 'back') { if (open) hideBar(); else ui.closePlayer(); }
    else if (name === 'stop') ui.closePlayer();
    else if (name === 'playpause') toggle();
    else if (name === 'play') toggle(true);
    else if (name === 'pause') toggle(false);
    else if (name === 'rw' || name === 'ff') jump(name === 'ff' ? 30 : -30);
    else if (open) {
      if (name === 'ok') document.activeElement.click();
      // вверх из верхнего ряда и вниз из нижнего закрывают меню
      else if (!ZP.focus.move(bar, name) && (name === 'up' || name === 'down')) hideBar();
    }
    else if (name === 'ok') { if (p.backend && p.skip) p.backend.seek(p.skip); else toggle(); }
    else if (name === 'left' || name === 'right') jump(name === 'right' ? 10 : -10);
    else if (name === 'up' || name === 'down') showBar();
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
