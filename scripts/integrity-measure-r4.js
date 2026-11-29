'use strict';
/**
 * integrity-measure-r4.js — 第四轮数据完整性与分层/去重/套卷引用台账实测（只读，不改源文件）。
 * 输出 artifacts/reports/integrity-round4.json；口径与 round3 一致，
 * 新增套卷共享 ID 引用拆分（top-id / top-signature / paper-only-shared）统计。
 */
const fs = require('fs');
const path = require('path');
const { loadFullBank } = require('../tests/helpers/loadBank');

const ART = process.env.CQ_ARTIFACTS || path.resolve(__dirname, '..', '..', '..', 'artifacts');
const REPORT_DIR = path.join(ART, 'reports');
fs.mkdirSync(REPORT_DIR, { recursive: true });

const bank = loadFullBank();
const v = bank.validate();
const rawChoice = bank.allChoice();
const deduped = bank.deduplicatedChoice();
const groups = bank.duplicateGroups();
const answered = bank.bigWithAnswer();
const selfOnly = bank.bigWithoutAnswer();

let choiceRefs = 0, bigRefs = 0, embeddedChoiceOcc = 0, embeddedBigOcc = 0;
for (const p of bank.registry.papers) {
  for (const q of (p.questions || [])) {
    choiceRefs++;
    const id = typeof q === 'object' && q != null ? String(q.id) : String(q);
    if (!bank.registry.choiceIndex.has(id)) embeddedChoiceOcc++;
  }
  for (const x of (p.big || [])) {
    bigRefs++;
    const id = typeof x === 'object' && x != null ? String(x.id) : String(x);
    if (!bank.registry.bigIndex.has(id)) embeddedBigOcc++;
  }
}

let copyMap = null;
const mapPath = path.join(REPORT_DIR, 'paper-copy-round4.json');
if (fs.existsSync(mapPath)) copyMap = JSON.parse(fs.readFileSync(mapPath, 'utf8'));

const report = {
  measuredAt: new Date().toISOString(),
  round: 4,
  counts: {
    choiceRaw: rawChoice.length,
    choiceDeduped: deduped.length,
    bigRaw: bank.registry.rawBigCount,
    bigUsable: bank.registry.big.length,
    bigExcluded: bank.registry.excluded.filter(x => x.kind === 'big').length,
    bigWithAnswer: answered.length,
    bigSelfOnly: selfOnly.length,
    knowledge: bank.registry.knowledge.length,
    papers: bank.registry.papers.length,
    choiceRefs, bigRefs,
    embeddedChoiceCopiesOccurrences: embeddedChoiceOcc,
    embeddedChoiceCopiesUnique: bank.registry.embeddedChoice.size,
    embeddedBigCopiesOccurrences: embeddedBigOcc,
    embeddedBigCopiesUnique: bank.registry.embeddedBig.size,
    paperOnlyChoice: bank.registry.embeddedChoice.size,
    paperOnlyBig: bank.registry.embeddedBig.size,
  },
  copyReference: copyMap ? copyMap.byMatch : null,
  excluded: bank.registry.excluded.filter(x => x.kind === 'big').map(x => ({ id: x.id, kind: x.kind, reason: x.reason, raw: x.raw })),
  duplicateSignatureGroups: groups.map(g => ({ count: g.count, ids: g.ids })),
  anomalies: {
    duplicateIds: v.duplicateIds.length,
    missingQuestionText: v.missingQuestionText.length,
    invalidOptions: v.invalidOptions.length,
    invalidAnswer: v.invalidAnswer.length,
    answerOutOfRange: v.answerOutOfRange.length,
    duplicateSignatureGroups: v.duplicateSignatureGroups,
    bigMissingQuestion: v.bigMissingQuestion.length,
    bigMissingAnswer: v.bigMissingAnswer.length,
    bigMissingAnalysis: v.bigMissingAnalysis.length,
  },
  caveats: [
    '选择题与有答案大题的答案均未逐题核定，不承诺正确率。',
    '721 道缺答案大题仅可对照题目自评，应用内不自动判分，本轮未把任何仅自评内容改为有答案。',
    '重复签名组保留原始台账，去重视图每组仅保留首条；原始题未删除。',
    '套卷内嵌副本已规范化为共享 ID 引用；原始 papers.json 保留未改，映射见 paper-copy-round4.json。',
  ],
  ok: v.ok,
};

fs.writeFileSync(path.join(REPORT_DIR, 'integrity-round4.json'), JSON.stringify(report, null, 2));
console.log('完整性台账已写入：integrity-round4.json');
console.log(JSON.stringify(report.counts, null, 2));
console.log('ok =', report.ok);

if (!report.ok) {
  // 允许保留的台账：重复签名组、大题缺答案/缺解析（仅自评）；其余结构异常计入失败。
  const tolerated = new Set(['duplicateSignatureGroups', 'bigMissingAnswer', 'bigMissingAnalysis']);
  const bad = Object.entries(report.anomalies)
    .filter(([k, n]) => typeof n === 'number' && n > 0 && !tolerated.has(k))
    .map(([k, n]) => `${k}=${n}`)
    .join('; ');
  console.error('❌ 完整性门禁未通过：' + (bad || 'validate.ok=false'));
  process.exit(1);
}
