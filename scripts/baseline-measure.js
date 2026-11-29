/**
 * baseline-measure.js — 基线实测与数据完整性体检（只读，不改任何源文件）。
 *
 * 用法：
 *   node scripts/baseline-measure.js <baseline/index.html> [out.json]
 *
 * 输出：结构化 JSON（题量口径、分类/答案分布、schema 校验、交叉引用、字段覆盖、
 * 重复签名、渲染转义点位、外联与密钥扫描）。所有数字均为脚本实测，不引用审计口径。
 */
'use strict';

const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { extractArray } = require('./lib/extract');

function main() {
  const htmlPath = process.argv[2] || 'artifacts/baseline/index.html';
  const outJson = process.argv[3] || 'artifacts/baseline/baseline-data.json';
  const html = fs.readFileSync(htmlPath, 'utf8');
  const buf = fs.readFileSync(htmlPath);

  const result = {
    measuredAt: new Date().toISOString(),
    source: {
      path: htmlPath,
      bytes: buf.length,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      lines: html.split('\n').length,
    },
    arrays: {},
    validation: {},
    renderAudit: {},
    security: {},
    staleMarkup: {},
  };

  // ---------- 1. 提取五个内联常量 ----------
  const QUESTIONS = extractArray(html, 'QUESTIONS');
  const BIG_QUESTIONS = extractArray(html, 'BIG_QUESTIONS');
  const KNOWLEDGE = extractArray(html, 'KNOWLEDGE');
  const PAPERS = extractArray(html, 'PAPERS');
  let TAG_COUNT = null;
  try { TAG_COUNT = extractArray(html, 'TAG_COUNT'); } catch { TAG_COUNT = null; }

  const prefix = (id) => {
    const m = String(id).match(/^[A-Za-z]+_/);
    return m ? m[0] : 'numeric';
  };
  const countBy = (arr, fn) => {
    const o = {};
    for (const x of arr) { const k = fn(x); o[k] = (o[k] || 0) + 1; }
    return o;
  };

  result.arrays.questions = {
    count: QUESTIONS.length,
    idPrefix: countBy(QUESTIONS, q => prefix(q.id)),
    category: countBy(QUESTIONS, q => q.cat || '(none)'),
    answer: countBy(QUESTIONS, q => q.ans || '(none)'),
  };
  result.arrays.bigQuestions = {
    count: BIG_QUESTIONS.length,
    idPrefix: countBy(BIG_QUESTIONS, b => prefix(b.id)),
    category: countBy(BIG_QUESTIONS, b => b.cat || '(none)'),
    type: countBy(BIG_QUESTIONS, b => b.type || b.qtype || '(none)'),
  };
  result.arrays.knowledge = { count: KNOWLEDGE.length, category: countBy(KNOWLEDGE, k => k.cat || '(none)') };
  result.arrays.papers = { count: PAPERS.length };
  result.arrays.tagCount = TAG_COUNT ? { length: TAG_COUNT.length } : null;

  // ---------- 2. 选择题 schema 校验 ----------
  const qIds = new Set();
  const dupQIds = [];
  const badAns = [];
  const badOpts = [];
  const missingQ = [];
  const ansOutOfRange = [];
  for (const q of QUESTIONS) {
    if (qIds.has(q.id)) dupQIds.push(q.id);
    qIds.add(q.id);
    if (!q.q) missingQ.push(q.id);
    if (!Array.isArray(q.opts) || q.opts.length < 2 || q.opts.length > 6) badOpts.push(q.id);
    if (!'ABCD'.includes(q.ans)) badAns.push(q.id);
    const idx = q.ans ? q.ans.charCodeAt(0) - 65 : -1;
    if (Array.isArray(q.opts) && (idx < 0 || idx >= q.opts.length)) ansOutOfRange.push(q.id);
  }

  const sig = new Map();
  for (const q of QUESTIONS) {
    const k = [q.q, (q.opts || []).join('|'), q.ans].join('||').replace(/\s+/g, '');
    if (!sig.has(k)) sig.set(k, []);
    sig.get(k).push(q.id);
  }
  const dupGroups = [...sig.values()].filter(v => v.length > 1);

  const fieldCoverage = {};
  for (const f of ['code', 'tags', 'is_star', 'frequency', 'paper', 'detailed_exp', 'wrong_exps', 'appear_count', 'exp']) {
    fieldCoverage[f] = QUESTIONS.filter(q => q[f] !== undefined && q[f] !== null && q[f] !== '').length;
  }

  result.validation.questions = {
    duplicateIds: dupQIds.length,
    missingQuestionText: missingQ.length,
    invalidOptions: badOpts.length,
    invalidAnswerLetter: badAns.length,
    answerOutOfRange: ansOutOfRange.length,
    duplicateSignatureGroups: dupGroups.length,
    duplicateSignatureExtra: dupGroups.reduce((n, v) => n + v.length - 1, 0),
    fieldCoverage,
  };

  // ---------- 3. 大题 schema 校验 ----------
  const missingBigAnswer = BIG_QUESTIONS.filter(b => !b.answer && !b.answer_code).length;
  const missingBigAnalysis = BIG_QUESTIONS.filter(b => !b.analysis).length;
  const missingBigQuestion = BIG_QUESTIONS.filter(b => !b.question && !b.title).length;
  const fillAnswersCount = BIG_QUESTIONS.filter(b => b.fill_answers).length;
  result.validation.bigQuestions = {
    missingAnswer: missingBigAnswer,
    missingAnalysis: missingBigAnalysis,
    missingQuestion: missingBigQuestion,
    withFillAnswers: fillAnswersCount,
    withTitle: BIG_QUESTIONS.filter(b => b.title).length,
  };

  // ---------- 4. 套题交叉引用（解析 vs 内嵌副本） ----------
  const bIds = new Set(BIG_QUESTIONS.map(b => b.id));
  let paperChoiceRefs = 0, paperChoiceResolved = 0, paperChoiceEmbedded = 0;
  const paperBigRefs = 0, paperBigResolved = 0, paperBigEmbedded = 0;
  let pbRefs = 0, pbResolved = 0, pbEmbedded = 0;
  for (const p of PAPERS) {
    for (const q of (p.questions || [])) {
      paperChoiceRefs++;
      if (qIds.has(q.id)) paperChoiceResolved++; else paperChoiceEmbedded++;
    }
    for (const b of (p.big || [])) {
      pbRefs++;
      if (bIds.has(b.id)) pbResolved++; else pbEmbedded++;
    }
  }
  result.validation.papers = {
    choiceRefs: paperChoiceRefs,
    choiceResolvedToBank: paperChoiceResolved,
    choiceEmbeddedCopies: paperChoiceEmbedded,
    bigRefs: pbRefs,
    bigResolvedToBank: pbResolved,
    bigEmbeddedCopies: pbEmbedded,
  };

  result.validation.knowledge = {
    missingContent: KNOWLEDGE.filter(k => !k.content && !k.desc).length,
    withTips: KNOWLEDGE.filter(k => k.tips && k.tips.length).length,
    withMistakes: KNOWLEDGE.filter(k => k.mistakes && k.mistakes.length).length,
  };

  // ---------- 5. 渲染/转义审计（代码侧，不含数据行内容） ----------
  const codeOnly = html.split('\n').filter((_, i) => !(i >= 1240 && i <= 1244)).join('\n');
  result.renderAudit.innerHTMLAssignments = (codeOnly.match(/\.innerHTML\s*=/g) || []).length;
  result.renderAudit.escapeHtmlCallSites = (codeOnly.match(/escapeHtml\(/g) || []).length;
  result.renderAudit.textContentAssignments = (codeOnly.match(/\.textContent\s*=/g) || []).length;

  // ---------- 6. 安全扫描 ----------
  const urls = [...html.matchAll(/https?:\/\/[^"' )\s\\]+/g)].map(m => m[0]);
  const externalUrls = [...new Set(urls)].filter(u => !u.includes('ncre.neea.edu.cn'));
  const secretPatterns = codeOnly.match(/sk-[A-Za-z0-9]{10,}|api[_-]?key\s*[:=]|Bearer\s+[A-Za-z0-9._-]{10,}/gi) || [];
  result.security = {
    uniqueUrlHosts: [...new Set(urls.map(u => { try { return new URL(u).hostname; } catch { return u; } }))],
    nonOfficialUrls: externalUrls.length,
    secretPatternMatchesInCode: secretPatterns.length,
    runtimeFetchCalls: (codeOnly.match(/\bfetch\s*\(/g) || []).length,
  };

  // ---------- 7. 标记中遗留的静态旧口径数字 ----------
  result.staleMarkup = {
    occurrencesOf1856: (html.match(/1856/g) || []).length,
    occurrencesOf645: (html.match(/645/g) || []).length,
    storageKey: (html.match(/cquiz_v\d+/) || [])[0] || null,
    appVersion: (html.match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1] || null,
  };

  fs.mkdirSync(path.dirname(outJson), { recursive: true });
  fs.writeFileSync(outJson, JSON.stringify(result, null, 2));

  // 控制台摘要
  console.log('=== 基线实测摘要（' + htmlPath + '）===');
  console.log('文件字节:', result.source.bytes, ' SHA256:', result.source.sha256.slice(0, 16) + '…');
  console.log('选择题 QUESTIONS:', result.arrays.questions.count, ' 大题:', result.arrays.bigQuestions.count,
    ' 知识点:', result.arrays.knowledge.count, ' 套题:', result.arrays.papers.count);
  console.log('选择题分类:', JSON.stringify(result.arrays.questions.category));
  console.log('答案分布:', JSON.stringify(result.arrays.questions.answer));
  console.log('schema 异常: 重复id', result.validation.questions.duplicateIds,
    ' 无效选项', result.validation.questions.invalidOptions,
    ' 无效答案', result.validation.questions.invalidAnswerLetter,
    ' 签名重复组', result.validation.questions.duplicateSignatureGroups);
  console.log('大题: 缺答案', result.validation.bigQuestions.missingAnswer,
    ' 缺解析', result.validation.bigQuestions.missingAnalysis);
  console.log('套题引用: 选择', result.validation.papers.choiceResolvedToBank + '/' + result.validation.papers.choiceRefs,
    '解析入库, 内嵌', result.validation.papers.choiceEmbeddedCopies,
    '; 大题', result.validation.papers.bigResolvedToBank + '/' + result.validation.papers.bigRefs);
  console.log('innerHTML 赋值:', result.renderAudit.innerHTMLAssignments,
    ' escapeHtml 调用:', result.renderAudit.escapeHtmlCallSites,
    ' 代码内 fetch:', result.security.runtimeFetchCalls);
  console.log('输出:', outJson);
}

main();
