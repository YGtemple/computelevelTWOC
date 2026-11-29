'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createStore, CURRENT_KEY, LEGACY_KEY, dateKey } = require('../src/js/store');

function memoryAdapter(seed) {
  const bag = Object.assign({}, seed || {});
  return {
    bag,
    getItem: k => (k in bag ? bag[k] : null),
    setItem: (k, v) => { bag[k] = String(v); },
    removeItem: k => { delete bag[k]; },
  };
}

function offsetKey(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return dateKey(d);
}

test('答题记录：答错进错题本，答对比移出错题本', () => {
  const store = createStore(memoryAdapter());
  store.load();
  store.recordAnswer('q1', false);
  assert.deepStrictEqual(store.state.wrongs, ['q1']);
  store.recordAnswer('q1', true);
  assert.deepStrictEqual(store.state.wrongs, []);
  assert.strictEqual(store.state.answered.q1.correct, true);
});

test('收藏切换：加入与移除；重复 id 在加载清洗层去重', () => {
  const store = createStore(memoryAdapter());
  store.load();
  assert.strictEqual(store.toggleFavorite('q1'), true);
  assert.deepStrictEqual(store.state.favorites, ['q1']);
  assert.strictEqual(store.toggleFavorite('q1'), false);
  assert.deepStrictEqual(store.state.favorites, []);

  const seeded = createStore(memoryAdapter({
    [CURRENT_KEY]: JSON.stringify({ answered: {}, wrongs: [], favorites: ['d', 'd', 'd'] }),
  }));
  seeded.load();
  assert.deepStrictEqual(seeded.state.favorites, ['d']);
});

test('持久化往返：保存后新实例可恢复', () => {
  const adapter = memoryAdapter();
  const a = createStore(adapter);
  a.load();
  a.recordAnswer('q9', false);
  a.toggleFavorite('q9');
  const b = createStore(adapter);
  b.load();
  assert.deepStrictEqual(b.state.wrongs, ['q9']);
  assert.deepStrictEqual(b.state.favorites, ['q9']);
});

test('从旧键 cquiz_v15 迁移并合并到新键', () => {
  const legacy = JSON.stringify({ answered: { old1: { correct: false } }, wrongs: ['old1'], favorites: ['old2'] });
  const adapter = memoryAdapter({ [LEGACY_KEY]: legacy });
  const store = createStore(adapter);
  store.load();
  assert.deepStrictEqual(store.state.wrongs, ['old1']);
  assert.deepStrictEqual(store.state.favorites, ['old2']);
  assert.ok(adapter.bag[CURRENT_KEY]);
});

test('脏数据清洗：非数组字段被丢弃，id 统一转字符串', () => {
  const adapter = memoryAdapter({
    [CURRENT_KEY]: JSON.stringify({ answered: { 5: { correct: 1 } }, wrongs: 'not-array', favorites: { a: 1 }, extra: 1 }),
  });
  const store = createStore(adapter);
  store.load();
  assert.deepStrictEqual(store.state.wrongs, []);
  assert.deepStrictEqual(store.state.favorites, []);
  assert.strictEqual(store.state.answered['5'].correct, true);
});

test('导入快照：合并计数；非法结构跳过', () => {
  const store = createStore(memoryAdapter());
  store.load();
  const r = store.importSnapshot({ answered: { a: { correct: false } }, wrongs: ['a'], favorites: ['b'] });
  assert.strictEqual(r.merged, true);
  assert.ok(r.imported >= 3);
  const bad = store.importSnapshot(null);
  assert.strictEqual(bad.skipped, 1);
});

test('clearAll 清空进度并移除新旧存储键', () => {
  const adapter = memoryAdapter({ [LEGACY_KEY]: '{}', [CURRENT_KEY]: '{}' });
  const store = createStore(adapter);
  store.load();
  store.recordAnswer('x', false);
  store.clearAll();
  assert.deepStrictEqual(store.state.wrongs, []);
  assert.ok(!adapter.bag[CURRENT_KEY]);
  assert.ok(!adapter.bag[LEGACY_KEY]);
});

test('统计持久化：reload 新实例恢复今日计数与连续打卡', () => {
  const adapter = memoryAdapter();
  const a = createStore(adapter);
  a.load();
  a.recordAnswer('q1', { selected: 'A', correct: true });

  // 模拟刷新：同一适配器新建实例并 load
  const b = createStore(adapter);
  b.load();
  assert.strictEqual(b.state.todayCount, 1);
  assert.strictEqual(b.state.streakDays, 1);
  assert.strictEqual(b.state.todayDate, dateKey(new Date()));
  assert.strictEqual(b.state.lastAnswerDate, dateKey(new Date()));
});

test('统计：同日重复作答不增计数；同日新题计数 +1，连续天数不变', () => {
  const store = createStore(memoryAdapter());
  store.load();
  store.recordAnswer('q1', { selected: 'A', correct: true });
  store.recordAnswer('q1', { selected: 'A', correct: true }); // 同题重复
  assert.strictEqual(store.state.todayCount, 1);
  assert.strictEqual(store.state.streakDays, 1);

  store.recordAnswer('q2', { selected: 'B', correct: false }); // 同日新题
  assert.strictEqual(store.state.todayCount, 2);
  assert.strictEqual(store.state.streakDays, 1);
});

test('统计：跨日加载清零今日计数；昨天有记录则连续 +1', () => {
  const yesterday = offsetKey(-1);
  const adapter = memoryAdapter({
    [CURRENT_KEY]: JSON.stringify({
      answered: { q1: { selected: 'A', correct: true, firstCorrect: true, count: 1, time: Date.now() } },
      wrongs: [], favorites: [],
      todayDate: yesterday, todayCount: 3, streakDays: 2, lastAnswerDate: yesterday,
    }),
  });
  const store = createStore(adapter);
  store.load();
  // 过期的今日计数清零；连续天数不在加载时重置
  assert.strictEqual(store.state.todayCount, 0);
  assert.strictEqual(store.state.todayDate, dateKey(new Date()));
  assert.strictEqual(store.state.streakDays, 2);

  store.recordAnswer('q2', { selected: 'A', correct: true });
  assert.strictEqual(store.state.todayCount, 1);
  assert.strictEqual(store.state.streakDays, 3); // 昨天连续 → +1
  assert.strictEqual(store.state.lastAnswerDate, dateKey(new Date()));
});

test('统计：断档后首次作答连续天数重置为 1', () => {
  const oldDay = offsetKey(-3);
  const adapter = memoryAdapter({
    [CURRENT_KEY]: JSON.stringify({
      answered: {}, wrongs: [], favorites: [],
      todayDate: oldDay, todayCount: 5, streakDays: 5, lastAnswerDate: oldDay,
    }),
  });
  const store = createStore(adapter);
  store.load();
  store.recordAnswer('q1', { selected: 'A', correct: true });
  assert.strictEqual(store.state.todayCount, 1);
  assert.strictEqual(store.state.streakDays, 1); // 非昨天连续 → 断档重置
});

test('统计：断档多日 reload 时旧连续天数加载即清零并回写', () => {
  const oldDay = offsetKey(-3);
  const adapter = memoryAdapter({
    [CURRENT_KEY]: JSON.stringify({
      answered: { q1: { selected: 'A', correct: true, firstCorrect: true, count: 1, time: Date.now() } },
      wrongs: [], favorites: [],
      todayDate: oldDay, todayCount: 5, streakDays: 5, lastAnswerDate: oldDay,
    }),
  });
  const store = createStore(adapter);
  store.load();
  assert.strictEqual(store.state.streakDays, 0); // 早于昨天 → 旧连续天数失效
  assert.strictEqual(store.state.todayCount, 0);
  assert.strictEqual(store.state.lastAnswerDate, oldDay); // 日期保留，供下次作答判定
  const persisted = JSON.parse(adapter.bag[CURRENT_KEY]);
  assert.strictEqual(persisted.streakDays, 0); // 已回写持久化快照
});

test('统计：脏统计字段清洗回落默认值，旧快照缺字段不报错', () => {
  const adapter = memoryAdapter({
    [CURRENT_KEY]: JSON.stringify({
      answered: {}, wrongs: 'not-array', favorites: { a: 1 },
      todayDate: 'not-a-date', todayCount: -3, streakDays: 'x', lastAnswerDate: 123,
    }),
  });
  const store = createStore(adapter);
  store.load();
  assert.strictEqual(store.state.todayDate, dateKey(new Date()));
  assert.strictEqual(store.state.todayCount, 0);
  assert.strictEqual(store.state.streakDays, 0);
  assert.strictEqual(store.state.lastAnswerDate, '');
});

test('统计：导出快照携带统计字段，导入后合并保留', () => {
  const a = createStore(memoryAdapter());
  a.load();
  a.recordAnswer('q1', false);
  const snap = a.exportSnapshot();
  assert.ok(Object.prototype.hasOwnProperty.call(snap, 'todayDate'));
  assert.ok(Object.prototype.hasOwnProperty.call(snap, 'todayCount'));
  assert.ok(Object.prototype.hasOwnProperty.call(snap, 'streakDays'));
  assert.ok(Object.prototype.hasOwnProperty.call(snap, 'lastAnswerDate'));
  assert.strictEqual(snap.todayCount, 1);
  assert.strictEqual(snap.streakDays, 1);

  const b = createStore(memoryAdapter());
  b.load();
  const r = b.importSnapshot(snap);
  assert.strictEqual(r.merged, true);
  assert.strictEqual(b.state.todayCount, 1);
  assert.strictEqual(b.state.streakDays, 1);
  assert.strictEqual(b.state.lastAnswerDate, snap.lastAnswerDate);
});
