'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createStore, CURRENT_KEY, LEGACY_KEY } = require('../src/js/store');

function memoryAdapter(seed) {
  const bag = Object.assign({}, seed || {});
  return {
    bag,
    getItem: k => (k in bag ? bag[k] : null),
    setItem: (k, v) => { bag[k] = String(v); },
    removeItem: k => { delete bag[k]; },
  };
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
