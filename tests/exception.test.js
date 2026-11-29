'use strict';
// 第四轮补充：核心异常分支与容错路径单元测试（损坏快照 / 写入配额 / 冲突合并 /
// 旁路对象回退 / 洗牌不可变 / 纯文本回退）。均为纯逻辑，无 DOM 依赖。
const test = require('node:test');
const assert = require('node:assert');
const { createStore, CURRENT_KEY, LEGACY_KEY } = require('../src/js/store');
const { createBank } = require('../src/js/bank');
const { asText } = require('../src/js/escape');

function memAdapter(seed) {
  const bag = Object.assign({}, seed || {});
  return {
    bag,
    getItem: k => (k in bag ? bag[k] : null),
    setItem: (k, v) => { bag[k] = String(v); },
    removeItem: k => { delete bag[k]; },
  };
}

test('损坏的当前键快照：JSON.parse 失败回退空状态，不抛断应用', () => {
  const adapter = memAdapter({ [CURRENT_KEY]: '{这不是合法 JSON' });
  const store = createStore(adapter);
  const state = store.load();
  assert.deepStrictEqual(state.wrongs, []);
  assert.deepStrictEqual(state.favorites, []);
  assert.deepStrictEqual(state.answered, {});
});

test('损坏的旧键快照：迁移解析失败同样回退空状态', () => {
  const adapter = memAdapter({ [LEGACY_KEY]: '{' });
  const store = createStore(adapter);
  const state = store.load();
  assert.deepStrictEqual(state.wrongs, []);
});

test('写入配额异常：setItem 抛错时保留内存状态，调用方不被打断', () => {
  const failing = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => { throw new Error('QuotaExceededError'); },
  };
  const store = createStore(failing);
  store.load();
  assert.doesNotThrow(() => store.recordAnswer('q1', false));
  assert.deepStrictEqual(store.state.wrongs, ['q1']);
  assert.doesNotThrow(() => store.toggleFavorite('q1'));
  assert.deepStrictEqual(store.state.favorites, ['q1']);
});

test('removeWrong：从错题本移除指定 id，其余保留', () => {
  const store = createStore(memAdapter());
  store.load();
  store.recordAnswer('a', false);
  store.recordAnswer('b', false);
  store.removeWrong('a');
  assert.deepStrictEqual(store.state.wrongs, ['b']);
  store.removeWrong('not-present');
  assert.deepStrictEqual(store.state.wrongs, ['b']);
});

test('exportSnapshot：结构字段齐全且不含身份/凭据字段', () => {
  const store = createStore(memAdapter());
  store.load();
  store.recordAnswer('q1', true);
  store.toggleFavorite('q1');
  const snap = store.exportSnapshot();
  assert.strictEqual(snap.app, 'computelevelTWOC');
  assert.ok(typeof snap.exportedAt === 'string');
  assert.ok(snap.answered && Array.isArray(snap.wrongs) && Array.isArray(snap.favorites));
  for (const forbidden of ['token', 'password', 'phone', 'email', 'name', 'uid']) {
    assert.ok(!(forbidden in snap), `快照不应含 ${forbidden} 字段`);
  }
});

test('导入冲突合并：作答次数累加、正确状态取并集、首答结果保留、时间取最近', () => {
  const store = createStore(memAdapter());
  store.load();
  store.recordAnswer('q1', { selected: 'A', correct: true });
  const merged = store.importSnapshot({
    answered: { q1: { selected: 'B', correct: false, firstCorrect: false, count: 2, time: 1 } },
    wrongs: ['q1'], favorites: ['fav1'],
  });
  assert.strictEqual(merged.merged, true);
  const entry = store.state.answered.q1;
  assert.strictEqual(entry.count, 3);          // 1 + 2 累加
  assert.strictEqual(entry.correct, true);      // 并集：首次答对保留
  assert.strictEqual(entry.firstCorrect, true); // 首答结果不被覆盖
  assert.strictEqual(entry.selected, 'A');       // 已有所选优先
  assert.deepStrictEqual(store.state.favorites, ['fav1']);
});

test('导入空快照：无任何可合并条目，记 skipped 且不标记 merged', () => {
  const store = createStore(memAdapter());
  store.load();
  const r = store.importSnapshot({ answered: {}, wrongs: [], favorites: [] });
  assert.strictEqual(r.merged, false);
  assert.strictEqual(r.skipped, 1);
  assert.strictEqual(r.imported, 0);
});

test('题库：registerPapers 兼容旧格式内嵌对象副本并登记到旁路索引', () => {
  const bank = createBank();
  bank.registerChoice('c', [{ id: 'c1', q: '顶层题', opts: ['A', 'B'], ans: 'A', cat: 'c' }]);
  bank.registerPapers([{
    name: 'p1',
    questions: [
      'c1', // 字符串引用：顶层命中
      { id: 'x9', q: '旁路题', opts: ['A', 'B'], ans: 'B' }, // 对象副本：旁路回退
    ],
    big: [{ id: 'xb', title: '旁路大题', question: '内容' }],
  }]);
  assert.ok(bank.findQuestion('c1'));
  assert.ok(bank.findQuestion('x9'));
  assert.ok(bank.findBig('xb'));
  assert.strictEqual(bank.registry.embeddedChoice.get('x9').q, '旁路题');
});

test('题库：shuffle 返回新数组且不改变原集合，原数组不被修改', () => {
  const bank = createBank();
  const input = [1, 2, 3, 4, 5, 6];
  const out = bank.shuffle(input);
  assert.notStrictEqual(out, input);
  assert.deepStrictEqual([...out].sort((a, b) => a - b), [...input].sort((a, b) => a - b));
  assert.deepStrictEqual(input, [1, 2, 3, 4, 5, 6]);
});

test('escape.asText：空值回退空串，字符串原样返回（不转义，供 textContent 挂载）', () => {
  assert.strictEqual(asText(null), '');
  assert.strictEqual(asText(undefined), '');
  assert.strictEqual(asText('<b>x</b>'), '<b>x</b>');
});
