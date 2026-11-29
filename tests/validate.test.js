'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { loadFullBank } = require('./helpers/loadBank');

const bank = loadFullBank();

function assertChoiceSchema(q, where) {
  assert.ok(typeof q.q === 'string' && q.q.length > 0, `${where} 题干为空`);
  assert.ok(Array.isArray(q.opts) && q.opts.length >= 2 && q.opts.length <= 6, `${where} 选项非法`);
  const idx = q.ans.charCodeAt(0) - 65;
  assert.ok(idx >= 0 && idx < q.opts.length, `${where} 答案越界: ${q.ans}`);
  assert.ok(typeof q.exp === 'string' && q.exp.length > 0, `${where} 解析为空`);
}

test('顶层选择题逐条通过 schema 校验', () => {
  for (const q of bank.allChoice()) assertChoiceSchema(q, 'choice ' + q.id);
});

test('套卷内嵌选择题副本同样通过 schema 校验', () => {
  for (const q of bank.registry.embeddedChoice.values()) assertChoiceSchema(q, 'embedded ' + q.id);
});

test('大题完整性：空题干条目登记到 excluded；缺答案/解析仅按可展示集合统计（不擅自删题）', () => {
  const v = bank.validate();
  assert.deepStrictEqual(v.bigExcluded, ['big_418']);
  assert.deepStrictEqual(v.bigMissingQuestion, []);
  // 可展示 749 道中 28 道有参考答案，721 道缺答案与解析；原始 750 条记录在 excluded 台账
  assert.strictEqual(v.bigMissingAnswer.length, 721);
  assert.strictEqual(v.bigMissingAnalysis.length, 721);
});

test('知识点条目具备名称与正文', () => {
  for (const k of bank.registry.knowledge) {
    assert.ok(k.name && k.content, '知识点字段缺失: ' + k.id);
  }
});

test('选择题分类均在 manifest 登记范围内', () => {
  const known = new Set(bank.registry.manifest.subjects.map(s => s.key));
  for (const q of bank.allChoice()) assert.ok(known.has(q.cat), '未登记分类: ' + q.cat);
});

test('manifest 各科目题量之和等于选择题总数', () => {
  const sum = bank.registry.manifest.subjects.reduce((n, s) => n + s.count, 0);
  assert.strictEqual(sum, bank.registry.manifest.choiceTotal);
});
