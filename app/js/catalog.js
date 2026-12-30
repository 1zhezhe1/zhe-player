(function () {
  var root = typeof window === 'object' && window ? window : global;
  var ZP = root.ZP = root.ZP || {};
  var DAY = 24 * 3600 * 1000, PARALLEL = 8;
  var RANGES = {'2026': [2026, 2026], '2025': [2025, 2025], '2024': [2024, 2024], '2020–2023': [2020, 2023], '2010-е': [2010, 2019], 'до 2010': [0, 2009]};
  ZP.YEARS = ['2026', '2025', '2024', '2020–2023', '2010-е', 'до 2010'];

  ZP.applyFilters = function (items, filters, ignored) {
    var range = RANGES[filters.year];
    var list = items.filter(function (i) {
      return !ignored.has(i.sourceId + ':' + i.id)
        && filters.genres.every(function (g) { return i.genres.indexOf(g) !== -1; })
        && (!range || (i.year >= range[0] && i.year <= range[1]))
        && (!filters.type || i.type === filters.type)
        && (!filters.country || i.country === filters.country);
    });
    if (filters.sort !== 'rating') return list;
    var score = function (i) { return ((i.ratingSum || (i.rating || 0) * (i.votes || 0)) + 70) / ((i.votes || 0) + 20); };
    return list.sort(function (a, b) { return score(b) - score(a); });
  };

  // общий список раздела: сначала весь список источника по умолчанию в его порядке,
  // затем то, чего в нём нет, из остальных; каталог описаний (info) — последним
  ZP.mergeSources = function (lists, defaultId) {
    var ordered = lists.slice().sort(function (a, b) { return (b.sourceId === defaultId) - (a.sourceId === defaultId); });
    var result = [], byKey = new Map();
    var add = function (sourceId, raw) {
      var item = Object.assign({}, raw, {sourceId: sourceId}), keys = ZP.matchKeys(item);
      var same = keys.map(function (k) { return byKey.get(k); }).filter(Boolean)[0];
      var ref = {sourceId: sourceId, id: item.id};
      if (!same) {
        item.sources = [ref];
        result.push(item);
        same = item;
      } else {
        if (same.sources.some(function (s) { return s.sourceId === sourceId; })) return;
        var genres = same.genres.concat(item.genres.filter(function (g) { return same.genres.indexOf(g) === -1; }));
        if (sourceId === defaultId) {
          var sources = [ref].concat(same.sources);
          Object.assign(same, item, {sources: sources});
        } else same.sources.push(ref);
        same.genres = genres;
      }
      keys.forEach(function (k) { byKey.set(k, same); });
    };
    var later = function (l) { return !!l.info && l.sourceId !== defaultId; };
    ordered.filter(function (l) { return !later(l); }).concat(ordered.filter(later))
      .forEach(function (l) { l.items.forEach(function (i) { add(l.sourceId, i); }); });
    return result;
  };

  // та же дорама в каталоге описаний: по названию и году (год может расходиться на один),
  // а «Название 2 сезон» — по названию без номера сезона: там это один сериал
  ZP.findInfo = function (item, adapter) {
    var names = [item.title, item.originalTitle].concat(item.altTitles || []).filter(Boolean);
    var near = function (f) {
      return [-1, 0, 1].some(function (d) {
        return ZP.matchKeys(Object.assign({}, f, {year: f.year + d})).some(function (k) { return ZP.matchKeys(item).indexOf(k) !== -1; });
      });
    };
    var base = ZP.franchiseBase(item.title);
    var sameName = function (f) { return ZP.matchKeys({title: base, year: 1}).some(function (k) { return ZP.matchKeys(Object.assign({}, f, {year: 1})).indexOf(k) !== -1; }); };
    var queries = [item.title].concat(base !== item.title ? [base] : [], names.slice(1));
    var next = function (n) {
      if (n >= queries.length) return Promise.resolve(null);
      return adapter.search(queries[n]).then(function (results) {
        // дорама — это азиатский сериал: одноимённые западные фильмы не подходят
        var found = results.filter(function (f) { return !f.category || f.category === 'doramy'; });
        var hit = found.filter(near)[0] || (base !== item.title ? found.filter(sameName)[0] : null);
        return hit || next(n + 1);
      });
    };
    return next(0);
  };

  ZP.createCatalog = function (adapter, storage, clock) {
    var now = clock || Date.now, key = 'zp.catalog.' + adapter.id;
    var state = {items: [], next: 1, done: false, at: 0}, loading = null;
    try { var saved = JSON.parse(storage.getItem(key)); if (saved && saved.items) state = saved; } catch (e) { /* начинаем заново */ }
    var save = function () { try { storage.setItem(key, JSON.stringify(state)); } catch (e) { /* только в памяти */ } };

    function slim(item) {
      var copy = Object.assign({}, item, {sourceId: adapter.id});
      delete copy.description;
      return copy;
    }
    function fresh(items) {
      var known = new Set(state.items.map(function (i) { return i.id; }));
      return items.filter(function (i) { return !known.has(i.id); }).map(slim);
    }
    function settle(p) { return p.then(function (r) { return {r: r}; }, function (e) { return {e: e}; }); }
    function batch(onProgress) {
      var pages = [];
      for (var k = 0; k < PARALLEL; k++) pages.push(settle(adapter.latest(state.next + k)));
      return Promise.all(pages).then(function (results) {
        for (var i = 0; i < results.length; i++) {
          if (results[i].e) { save(); throw results[i].e; }
          state.items = state.items.concat(fresh(results[i].r.items));
          state.next++;
          if (!results[i].r.hasMore) { state.done = true; state.at = now(); break; }
        }
        save();
        if (onProgress) onProgress(state.items.length);
        if (!state.done) return batch(onProgress);
      });
    }

    return {
      items: function () { return state.items; },
      done: function () { return state.done; },
      loadAll: function (onProgress) {
        if (state.done) return Promise.resolve();
        if (!loading) loading = batch(onProgress).then(function () { loading = null; }, function (e) { loading = null; throw e; });
        return loading;
      },
      // раз в сутки: новые тайтлы до первого знакомого
      refresh: function () {
        if (!state.done || now() - state.at < DAY) return Promise.resolve();
        var found = [];
        var page = function (n) {
          return adapter.latest(n).then(function (r) {
            var added = fresh(r.items);
            found = found.concat(added);
            if (added.length === r.items.length && r.hasMore) return page(n + 1);
          });
        };
        return page(1).then(function () { state.items = found.concat(state.items); state.at = now(); save(); });
      }
    };
  };

  if (typeof module === 'object') module.exports = ZP;
})();
