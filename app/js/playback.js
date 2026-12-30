(function () {
  var root = typeof window === 'object' && window ? window : global;
  var ZP = root.ZP = root.ZP || {};

  ZP.pickVoice = function (voices, savedId) {
    for (var i = 0; i < voices.length; i++) if (voices[i].id === savedId) return {index: i, fallback: false};
    return {index: 0, fallback: true};
  };
  ZP.pickStream = function (streams, preferred) {
    for (var i = 0; i < streams.length; i++) if (streams[i].quality === preferred) return i;
    return 0;
  };
  ZP.skipTarget = function (skip, t) {
    var hit = skip && [skip.opening, skip.ending].filter(function (x) { return x && t >= x.start && t < x.end; })[0];
    return hit ? hit.end : null;
  };
  ZP.parseVtt = function (text, baseUrl) {
    var sec = function (s) { return s.split(':').reduce(function (a, x) { return a * 60 + parseFloat(x); }, 0); };
    var lines = String(text || '').split(/\r?\n/), result = [];
    lines.forEach(function (line, i) {
      var m = line.match(/^([\d:.]+)\s+-->\s+([\d:.]+)/), next = (lines[i + 1] || '').trim();
      if (m && next) result.push({start: sec(m[1]), end: sec(m[2]), url: new URL(next, baseUrl).href});
    });
    return result;
  };
  // тот же тайтл в других источниках: равное название и год; отказ источника не мешает
  ZP.findSources = function (item, adapters) {
    var keys = ZP.matchKeys(item);
    var others = adapters.filter(function (a) { return a.id !== item.sourceId; });
    return Promise.all(others.map(function (a) {
      var look = function (query) {
        return a.search(query).then(function (found) {
          var hit = found.filter(function (f) { return ZP.matchKeys(f).some(function (k) { return keys.indexOf(k) !== -1; }); })[0];
          return hit ? {sourceId: a.id, id: hit.id} : null;
        });
      };
      var original = item.originalTitle && item.originalTitle !== item.title ? item.originalTitle : '';
      return look(item.title).then(function (hit) { return hit || (original ? look(original) : null); })
        .catch(function () { return null; });
    })).then(function (list) { return list.filter(Boolean); });
  };
  // позиция из сообщения чужого плеера (Kodik); чужой origin игнорируется
  ZP.playerTime = function (event, embedUrl) {
    var d = event.data;
    if (!d || d.key !== 'kodik_player_time_update' || event.origin !== new URL(embedUrl).origin) return null;
    return typeof d.value === 'number' ? d.value : null;
  };

  // команда чужому плееру через postMessage; null — плеер команды не принимает
  ZP.playerCommand = function (embedUrl, method, seconds) {
    var host = new URL(embedUrl).hostname;
    if (/kodik/.test(host)) {
      var value = {method: method};
      if (method === 'seek') value.seconds = seconds;
      return {key: 'kodik_player_api', value: value};
    }
    if (/youtube/.test(host)) {
      var func = {play: 'playVideo', pause: 'pauseVideo', seek: 'seekTo'}[method];
      return JSON.stringify({event: 'command', func: func, args: method === 'seek' ? [seconds, true] : []});
    }
    return null;
  };

  if (typeof module === 'object') module.exports = ZP;
})();
