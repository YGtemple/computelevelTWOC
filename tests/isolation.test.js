'use strict';
/**
 * isolation.test.js — 仅自评大题与默认练习隔离门禁（第五轮）。
 *
 * 约束：721 道仅自评大题属于独立资料库，不得进入默认练习/模考组卷；
 * 应用内不自动判分，不补造答案/解析。本测试对真实数据与源码两处同时守护。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { loadFullBank } = require('./helpers/loadBank');

const ROOT = path.resolve(__dirname, '..');

test('真实数据：有答案/仅自评两区互斥且穷尽，self 区不含任何答案字段', () => {
  const bank = loadFullBank();
  const answered = bank.bigWithAnswer();
  const self = bank.bigWithoutAnswer();
  const usable = bank.registry.big;

  const ansIds = new Set(answered.map(b => b.id));
  for (const b of self) {
    assert.ok(!ansIds.has(b.id), 'self 条目不允许出现在有答案池');
    assert.ok(!bank.bigAnswered(b), 'self 条目不得携带 answer/answer_code');
    assert.ok(!(b.answer && String(b.answer).trim()), '不得补造 answer');
    assert.ok(!(b.answer_code && String(b.answer_code).trim()), '不得补造 answer_code');
  }
  assert.strictEqual(answered.length + self.length, usable.length, '两区穷尽可展示集合');
  // 口径基线：28 有答案 / 721 仅自评 / 749 可展示（空题干 1 条进排除台账）
  assert.strictEqual(answered.length, 28, '有答案大题基线应为 28');
  assert.strictEqual(self.length, 721, '仅自评大题基线应为 721');
  assert.strictEqual(usable.length, 749, '可展示大题基线应为 749');
});

test('源码守护：模考大题池只取有答案池；大题列表默认有答案分区', () => {
  const mockSrc = fs.readFileSync(path.join(ROOT, 'src/js/ui/mock.js'), 'utf8');
  // 模考大题池必须基于 bigWithAnswer，而不是全量 registry.big
  assert.match(mockSrc, /bigPool\s*=\s*bank\.bigWithAnswer\(\)/, '模考大题池须取自 bigWithAnswer');
  assert.ok(!/bigPool\s*=\s*bank\.registry\.big/.test(mockSrc), '模考大题池不得回退到全量 registry.big');

  const coreSrc = fs.readFileSync(path.join(ROOT, 'src/js/ui/core.js'), 'utf8');
  assert.match(coreSrc, /bigView:\s*'answered'/, '大题列表默认分区须为 answered');

  const listsSrc = fs.readFileSync(path.join(ROOT, 'src/js/ui/lists.js'), 'utf8');
  assert.match(listsSrc, /bigView === 'answered' \? bank\.bigWithAnswer\(\) : bank\.bigWithoutAnswer\(\)/,
    '大题视图必须按分区互斥取池');
});
