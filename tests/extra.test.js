'use strict';
// 第四轮补充：核心模块异常分支、空值回退、套卷引用规范化解析。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { loadFullBank, loadJson } = require('./helpers/loadBank');

const bank = loadFullBank();
const DATA = path.resolve(__dirname, '../src/data');

test('未知 id 的选择题/大题查询回退为 null，不抛错', () => {
  assert.strictEqual(bank.findQuestion('__no_such_id__'), null);
  assert.strictEqual(bank.findBig('__no_such_id__'), null);
});

test('空关键词搜索返回三个空分组', () => {
  const r = bank.search('');
  assert.deepStrictEqual(Object.keys(r).sort(), ['big', 'choice', 'knowledge']);
  assert.strictEqual(r.choice.length, 0);
  assert.strictEqual(r.big.length, 0);
  assert.strictEqual(r.knowledge.length, 0);
});

test('无匹配关键词的筛选返回空数组', () => {
  assert.strictEqual(bank.filterChoice({ keyword: 'zzz不存在的词zzz' }).length, 0);
  assert.strictEqual(bank.filterChoice({ cat: 'no-such-cat' }).length, 0);
});

test('bigUsable / bigAnswered 边界判定', () => {
  assert.strictEqual(bank.bigUsable(null), false);
  assert.strictEqual(bank.bigUsable({}), false);
  assert.strictEqual(bank.bigUsable({ question: '  ' }), false);
  assert.strictEqual(bank.bigUsable({ title: '有标题' }), true);
  assert.strictEqual(bank.bigAnswered(null), false);
  assert.strictEqual(bank.bigAnswered({ analysis: '有解析无答案' }), false);
  assert.strictEqual(bank.bigAnswered({ answer: 'A' }), true);
});

test('套卷规范化：questions/big 全部为共享 ID 引用，且引用均可解析', () => {
  const papers = loadJson('papers.normalized.json');
  assert.strictEqual(papers.length, 49);
  let unresolvedQ = 0, unresolvedB = 0;
  for (const p of papers) {
    for (const ref of (p.questions || [])) {
      assert.ok(typeof ref === 'string', '选择题引用应为字符串 id');
      if (!bank.findQuestion(ref)) unresolvedQ++;
    }
    for (const ref of (p.big || [])) {
      assert.ok(typeof ref === 'string', '大题引用应为字符串 id');
      if (!bank.findBig(ref)) unresolvedB++;
    }
  }
  assert.strictEqual(unresolvedQ, 0, '套卷选择题引用全部可解析');
  assert.strictEqual(unresolvedB, 0, '套卷大题引用全部可解析');
});

test('paper-only 旁路注册表中的副本均可按 id 命中', () => {
  const onlyChoice = JSON.parse(fs.readFileSync(path.join(DATA, 'paper-only-choice.json'), 'utf8'));
  const onlyBig = JSON.parse(fs.readFileSync(path.join(DATA, 'paper-only-big.json'), 'utf8'));
  for (const q of onlyChoice) assert.ok(bank.findQuestion(String(q.id)), `旁路选择题 ${q.id} 可命中`);
  for (const b of onlyBig) assert.ok(bank.findBig(String(b.id)), `旁路大题 ${b.id} 可命中`);
  assert.ok(onlyChoice.length > 0, '存在顶层未命中、入旁路共享注册表的选择题副本');
});

test('原始 papers.json 未被覆盖（仍为对象副本结构，供追溯）', () => {
  const raw = loadJson('papers.json');
  const sample = raw[0].questions[0];
  assert.ok(sample && typeof sample === 'object', '原始套卷保留内嵌对象副本');
});

test('快照导入：非法结构与非对象条目被跳过，不污染状态', () => {
  const mem = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const { createStore } = require('../src/js/store');
  const store = createStore(mem);
  store.load();
  const merged = store.importSnapshot({ answered: 'not-an-object', favorites: [1, 'x', null], wrongs: { a: 1 } });
  assert.ok(merged.merged);
  assert.deepStrictEqual(store.state.wrongs, []);
  assert.deepStrictEqual(store.state.answered, {});
});
