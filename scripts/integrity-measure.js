'use strict';
/**
 * integrity-measure.js — 第三轮数据完整性与分层/去重台账实测（只读，不改源文件）。
 * 输出 artifacts/reports/integrity-round3.json，字段口径沿用 integrity-round2.json，
 * 新增选择题去重后条数、重复签名组明细、大题两层分层计数。
 */
const fs = require('fs');
const path = require('path');
const { loadFullBank } = require('../tests/helpers/loadBank');

const ART = path.resolve(__dirname, '../../..', 'artifacts', 'reports');
fs.mkdirSync(ART, { recursive: true });

const bank = loadFullBank();
const v = bank.validate();
const rawChoice = bank.allChoice();
const deduped = bank.deduplicatedChoice();
const groups = bank.duplicateGroups();
const answered = bank.bigWithAnswer();
const selfOnly = bank.bigWithoutAnswer();

let embeddedChoiceOcc = 0;
let embeddedBigOcc = 0;
for (const p of bank.registry.papers) {
  for (const q of (p.questions || [])) {
    if (!bank.registry.choiceIndex.has(String(q.id))) embeddedChoiceOcc++;
  }
  for (const x of (p.bigQuestions || p.big || [])) {
    if (!bank.registry.bigIndex.has(String(x.id))) embeddedBigOcc++;
  }
}

const report = {
  measuredAt: new Date().toISOString(),
  round: 3,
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
    embeddedChoiceCopiesOccurrences: embeddedChoiceOcc,
    embeddedChoiceCopiesUnique: bank.registry.embeddedChoice.size,
    embeddedBigCopiesOccurrences: embeddedBigOcc,
    embeddedBigCopiesUnique: bank.registry.embeddedBig.size,
  },
  excluded: bank.registry.excluded.filter(x => x.kind === 'big').map(x => ({
    id: x.id,
    kind: x.kind,
    reason: x.reason,
    raw: x.raw,
  })),
  duplicateSignatureGroups: groups.map(g => ({
    count: g.count,
    ids: g.ids,
  })),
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
    '721 道缺答案大题仅可对照题目自评，应用内不自动判分。',
    '重复签名组保留原始台账，去重视图每组仅保留首条；原始题未删除。',
  ],
  ok: v.ok,
};

fs.writeFileSync(path.join(ART, 'integrity-round3.json'), JSON.stringify(report, null, 2));
console.log('完整性台账已写入：integrity-round3.json');
console.log(JSON.stringify(report.counts, null, 2));
console.log('ok =', report.ok);
