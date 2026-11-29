'use strict';
const fs = require('fs');
const path = require('path');
const { createBank } = require('../../src/js/bank');

const DATA_DIR = process.env.CQ_DATA_DIR || path.resolve(__dirname, '../../src/data');

function loadJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, rel), 'utf8'));
}

/** 载入全部已拆分数据块，返回 bank 实例（测试用，全量加载）。 */
function loadFullBank() {
  const bank = createBank();
  const manifest = loadJson('manifest.json');
  bank.registerManifest(manifest);
  for (const subject of manifest.subjects) {
    bank.registerChoice(subject.key, loadJson(path.join('choice', subject.key + '.json')));
  }
  bank.registerBig(loadJson('big.json'));
  bank.registerKnowledge(loadJson('knowledge.json'));
  bank.registerPapers(loadJson('papers.normalized.json'));
  // 规范化旁路共享注册表（顶层题库未命中的套卷副本）；文件缺失时回退空数组。
  try { bank.registerPaperOnlyChoice(loadJson('paper-only-choice.json')); } catch { /* 无旁路副本 */ }
  try { bank.registerPaperOnlyBig(loadJson('paper-only-big.json')); } catch { /* 无旁路副本 */ }
  return bank;
}

module.exports = { loadFullBank, loadJson, DATA_DIR };
