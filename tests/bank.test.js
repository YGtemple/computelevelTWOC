'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { loadFullBank } = require('./helpers/loadBank');

const bank = loadFullBank();

test('题库装载量与 manifest 清单一致（第二轮过滤口径）', () => {
  const manifest = bank.registry.manifest;
  assert.strictEqual(bank.allChoice().length, manifest.choiceTotal);
  // 大题：原始 750 条，空题干条目在注册层过滤并登记到 excluded，可展示 749 条
  assert.strictEqual(bank.registry.rawBigCount, manifest.bigTotal);
  assert.strictEqual(bank.registry.excluded.filter(x => x.kind === 'big').length, 1);
  assert.strictEqual(bank.registry.big.length, manifest.bigTotal - 1);
  assert.strictEqual(bank.registry.knowledge.length, manifest.knowledgeTotal);
  assert.strictEqual(bank.registry.papers.length, manifest.papersTotal);
  // 基线实测值：7442 / 750（原始）/ 43 / 49
  assert.strictEqual(manifest.choiceTotal, 7442);
  assert.strictEqual(manifest.bigTotal, 750);
  assert.strictEqual(manifest.knowledgeTotal, 43);
  assert.strictEqual(manifest.papersTotal, 49);
});

test('空题干大题登记到 excluded，且不进入可展示集合', () => {
  const excluded = bank.registry.excluded.filter(x => x.kind === 'big');
  assert.deepStrictEqual(excluded.map(x => x.id), ['big_418']);
  assert.ok(!bank.registry.big.some(b => String(b.id) === 'big_418'));
  assert.strictEqual(bank.bigWithAnswer().length, 28);
});

test('选择题 schema 无重复 id / 无效选项 / 无效答案字母 / 答案越界', () => {
  const v = bank.validate();
  assert.strictEqual(v.duplicateIds.length, 0);
  assert.strictEqual(v.invalidOptions.length, 0);
  assert.strictEqual(v.invalidAnswer.length, 0);
  assert.strictEqual(v.answerOutOfRange.length, 0);
  // 基线遗留：20 组同题同选项同答案签名，重构不擅自删题，仅记录
  assert.strictEqual(v.duplicateSignatureGroups, 20);
});

test('findQuestion / findBig 可命中顶层与套卷内嵌副本', () => {
  const sample = bank.allChoice()[0];
  assert.ok(bank.findQuestion(sample.id));
  const bigSample = bank.registry.big[0];
  assert.ok(bank.findBig(bigSample.id));
  // 套卷内嵌副本（不在顶层库）也应能回退命中
  const embedded = [...bank.registry.embeddedChoice.values()][0];
  if (embedded) assert.ok(bank.findQuestion(embedded.id));
});

test('filterChoice 支持科目 / 标签 / 收藏星标 / 关键词组合', () => {
  const c = bank.filterChoice({ cat: 'c' });
  assert.ok(c.length > 0 && c.every(q => q.cat === 'c'));
  const star = bank.filterChoice({ onlyStar: true });
  assert.ok(star.every(q => !!q.is_star) && star.length > 0);
  const kw = bank.filterChoice({ keyword: 'Windows' });
  assert.ok(kw.length > 0);
});

test('search 返回选择题 / 大题 / 知识点三个分组', () => {
  const r = bank.search('函数');
  assert.ok(Array.isArray(r.choice) && Array.isArray(r.big) && Array.isArray(r.knowledge));
  assert.ok(r.choice.length > 0);
});

test('stats 分类合计等于已加载选择题总数', () => {
  const s = bank.stats();
  const sum = Object.values(s.byCat).reduce((a, b) => a + b, 0);
  assert.strictEqual(sum, s.choiceLoaded);
  assert.strictEqual(s.big, 749);
});

test('大题分层：有参考答案 28，仅自评 721，二者互斥且合计等于可展示集合', () => {
  const answered = bank.bigWithAnswer();
  const self = bank.bigWithoutAnswer();
  assert.strictEqual(answered.length, 28);
  assert.strictEqual(self.length, 721);
  assert.strictEqual(answered.length + self.length, bank.registry.big.length);
  const overlap = answered.some(a => self.some(b => String(b.id) === String(a.id)));
  assert.ok(!overlap, '两个分区不得重叠');
});

test('去重签名台账保留原始条目；去重视图每组仅保留首条', () => {
  const groups = bank.duplicateGroups();
  assert.strictEqual(groups.length, 20);
  assert.ok(groups.every(g => g.ids.length > 1));
  const raw = bank.allChoice();
  const dedup = bank.deduplicatedChoice();
  assert.ok(dedup.length < raw.length, '去重后数量少于原始台账');
  // 原始注册表未删题
  assert.strictEqual(raw.length, 7442);
  // 去重后无重复签名
  const sigs = new Set(dedup.map(q => bank.questionSignature(q)));
  assert.strictEqual(sigs.size, dedup.length);
});
