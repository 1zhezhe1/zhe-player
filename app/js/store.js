(function () {
  var root = typeof window === 'object' && window ? window : global;
  var ZP = root.ZP = root.ZP || {};
  var KEY = 'zp.v1';
  var EXCLUSIVE = ['watching', 'planned', 'done', 'dropped', 'ignored'];
  var TAGS = ['этти', 'этии', 'сёнэн-ай', 'сёнен-ай', 'сёдзё-ай', 'хентай', 'эротика', 'яой', 'юри', 'порно'];

  function norm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9가-힣぀-ヿ一-鿿]/g, ''); }
  // без года тайтлы разных источников не объединяем: это может быть ремейк
  ZP.matchKeys = function (item) {
    if (!item.year) return [];
    return [item.title, item.originalTitle].concat(item.altTitles || []).map(norm).filter(Boolean).map(function (n) { return n + '|' + item.year; });
  };
  ZP.matchKey = function (item) { return ZP.matchKeys(item)[0] || item.sourceId + ':' + item.id; };
  ZP.resumeAt = function (p) { return p && p.pct < 95 ? p.t : 0; };

  function epKey(e) {
    if (typeof e !== 'object') return String(e);
    var id = e.number != null ? String(e.number) : String(e.name || e.id);
    return e.season > 1 ? 's' + e.season + ':' + id : id;
  }

  ZP.createStore = function (storage, clock) {
    var now = clock || Date.now;
    var empty = function () { return {records: [], history: {}, adult: false, pin: '8613', def: {}, tvFav: {}, tvVariant: {}, tags: null}; };
    var data = empty(), raw = null;
    try {
      raw = storage.getItem(KEY);
      if (raw) data = Object.assign(empty(), JSON.parse(raw));
    } catch (e) {
      try { storage.setItem('zp.backup', raw); } catch (ignored) { /* память переполнена */ }
    }
    // ТНТ в избранном с самого начала; один раз, чтобы убранный не возвращался
    if (!data.tvSeeded) { data.tvFav['ТНТ'] = true; data.tvSeeded = true; }
    data.adult = false; // при каждом запуске Adult выключен
    function save() { try { storage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* работаем из памяти */ } }

    function key(item) { return item.sourceId + ':' + item.id; }
    function find(ref) {
      var isKey = typeof ref === 'string', k = isKey ? ref : key(ref), keys = isKey ? [] : ZP.matchKeys(ref);
      return data.records.filter(function (r) {
        return r.refs.indexOf(k) !== -1 || r.match.some(function (m) { return keys.indexOf(m) !== -1; });
      })[0] || null;
    }
    function record(item) {
      var r = find(item);
      if (!r) {
        r = {uid: key(item), item: item, refs: [], match: [], lists: {}, progress: {}, last: null, voice: null, seen: item.seriesLabel || ''};
        data.records.push(r);
      }
      if (r.refs.indexOf(key(item)) === -1) r.refs.push(key(item));
      ZP.matchKeys(item).forEach(function (m) { if (r.match.indexOf(m) === -1) r.match.push(m); });
      return r;
    }

    function tags() { return (data.tags || TAGS).map(norm); }
    function isAdult(item) {
      var list = tags();
      return item.category === 'adult' || (item.genres || []).some(function (g) {
        return String(g).split(/[,.]/).some(function (part) { return list.indexOf(norm(part)) !== -1; });
      });
    }
    function visible(items) { return data.adult ? items : items.filter(function (i) { return !isAdult(i); }); }
    function shown(records) { return records.filter(function (r) { return visible([r.item]).length; }); }

    return {
      key: key,
      toggle: function (item, list) {
        var l = record(item).lists;
        if (l[list]) delete l[list];
        else {
          if (list !== 'fav') EXCLUSIVE.forEach(function (x) { delete l[x]; });
          l[list] = now();
        }
        save();
      },
      has: function (ref, list) { var r = find(ref); return !!(r && r.lists[list]); },
      list: function (list) {
        return shown(data.records.filter(function (r) { return r.lists[list]; }))
          .sort(function (a, b) { return b.lists[list] - a.lists[list]; }).map(function (r) { return r.item; });
      },
      ignored: function () {
        var set = new Set();
        data.records.forEach(function (r) { if (r.lists.ignored) r.refs.forEach(function (k) { set.add(k); }); });
        return set;
      },
      saveProgress: function (item, episode, t, duration) {
        if (!(t >= 5) || !(duration > 0)) return;
        var r = record(item), k = epKey(episode), pct = Math.round(t / duration * 100);
        r.item = item;
        r.progress[k] = {t: t, pct: pct};
        r.last = {episodeId: episode.id, name: episode.name, season: episode.season || null, t: t, pct: pct, at: now()};
        data.history[r.uid + '|' + k] = Object.assign({uid: r.uid}, r.last);
        save();
      },
      // для чужих плееров, которые не сообщают позицию
      markStarted: function (item, episode) {
        var r = record(item), k = r.uid + '|' + epKey(episode);
        r.item = item;
        r.last = {episodeId: episode.id, name: episode.name, season: episode.season || null, t: 0, pct: 0, at: now()};
        data.history[k] = Object.assign({uid: r.uid}, r.last);
        save();
      },
      progress: function (ref, episode) { var r = find(ref); return (r && r.progress[epKey(episode)]) || null; },
      last: function (ref) { var r = find(ref); return (r && r.last) || null; },
      continueList: function () {
        return shown(data.records.filter(function (r) { return r.last; }))
          .sort(function (a, b) { return b.last.at - a.last.at; }).map(function (r) { return r.item; });
      },
      history: function () {
        return Object.keys(data.history).map(function (k) {
          var h = data.history[k], r = data.records.filter(function (x) { return x.uid === h.uid; })[0];
          return r && Object.assign({item: r.item}, h);
        }).filter(function (h) { return h && visible([h.item]).length; }).sort(function (a, b) { return b.at - a.at; });
      },
      clearHistory: function () { data.history = {}; save(); },
      markSeen: function (item) { record(item).seen = item.seriesLabel || ''; save(); },
      hasNew: function (item) { var r = find(item); return !!(r && item.seriesLabel && r.seen !== item.seriesLabel); },
      voice: function (ref) { var r = find(ref); return (r && r.voice) || data['voice:' + (typeof ref === 'string' ? ref : key(ref))] || null; },
      setVoice: function (ref, voiceId) {
        var r = find(ref);
        if (r) r.voice = voiceId; else data['voice:' + (typeof ref === 'string' ? ref : key(ref))] = voiceId;
        save();
      },
      // копия: изменить adult можно только через toggleAdult с PIN
      settings: function () { return JSON.parse(JSON.stringify(data)); },
      toggleTvFav: function (name) { if (data.tvFav[name]) delete data.tvFav[name]; else data.tvFav[name] = true; save(); },
      setTvVariant: function (name, url) { data.tvVariant[name] = url; save(); },
      setDefault: function (category, sourceId) { data.def[category] = sourceId; save(); },
      toggleAdult: function (pin) {
        if (pin !== data.pin) return false;
        data.adult = !data.adult; save(); return true;
      },
      setTags: function (list) { if (Array.isArray(list)) { data.tags = list; save(); } },
      isAdult: isAdult,
      visible: visible,
      activeSources: function (sources) {
        return sources.filter(function (a) { return data.adult || a.categories.some(function (c) { return c !== 'adult'; }); });
      }
    };
  };

  if (typeof module === 'object') module.exports = ZP;
})();
