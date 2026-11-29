'use strict';
/**
 * normalize-papers.js — 套卷内嵌副本规范化构建（第四轮）。
 *
 * 输入（只读，不覆盖）：src/data/papers.json 原始套卷、顶层 choice 分块、big.json。
 * 输出：
 *  - src/data/papers.normalized.json  套卷题目/大题改为共享 ID 引用（字符串）。
 *  - src/data/paper-only-choice.json  顶层题库无法按 id/签名命中的选择题副本，去重后入共享旁路注册表。
 *  - src/data/paper-only-big.json     同上，大题副本。
 *  - artifacts/reports/paper-copy-round4.json  可追溯映射：内嵌出现位置 → 解析到的共享 ID / 匹配方式 / 内容哈希。
 *
 * 边界：本脚本只做引用规范化与去重登记，不改动任何答案/解析；721 道仅自评大题仍保持无答案状态。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'src', 'data');
const ART = process.env.CQ_ARTIFACTS || path.resolve(ROOT, '..', '..', 'artifacts');
const REPORT_DIR = path.join(ART, 'reports');

function sha16(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 16); }
function contentHash(obj) { return sha16(JSON.stringify(obj)); }
const norm = s => String(s == null ? '' : s).replace(/\s+/g, '');

function questionSignature(q) {
  return [q.q, (q.opts || []).join('|'), q.ans].join('||');
}
function bigSignature(b) {
  return [b.title || '', b.question || '', b.code || ''].join('||');
}

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }
function writeJson(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}

function main() {
  const papers = readJson(path.join(DATA, 'papers.json'));

  const topChoice = new Map();
  const choiceDir = path.join(DATA, 'choice');
  for (const f of fs.readdirSync(choiceDir)) {
    if (!f.endsWith('.json')) continue;
    for (const q of readJson(path.join(choiceDir, f))) topChoice.set(String(q.id), q);
  }
  const topBig = new Map(readJson(path.join(DATA, 'big.json')).map(b => [String(b.id), b]));

  const choiceSigTop = new Map();
  for (const q of topChoice.values()) {
    const s = norm(questionSignature(q));
    if (!choiceSigTop.has(s)) choiceSigTop.set(s, String(q.id));
  }
  const bigSigTop = new Map();
  for (const b of topBig.values()) {
    const s = norm(bigSignature(b));
    if (!bigSigTop.has(s)) bigSigTop.set(s, String(b.id));
  }

  const paperOnlyChoice = new Map(); // sig -> entry
  const paperOnlyBig = new Map();
  const copyMap = [];
  const normalized = [];

  const counters = { choiceId: 0, choiceSignature: 0, choicePaperOnly: 0, choiceAlreadyRef: 0,
    bigId: 0, bigSignature: 0, bigPaperOnly: 0, bigAlreadyRef: 0 };

  function resolveChoice(item, paperName, slot, idx) {
    if (typeof item === 'string' || typeof item === 'number') {
      counters.choiceAlreadyRef++;
      return String(item);
    }
    const embeddedId = item.id != null ? String(item.id) : null;
    const sig = norm(questionSignature(item));
    const hash = contentHash(item);
    let resolvedId, match;
    if (topChoice.has(embeddedId)) {
      resolvedId = topChoice.get(embeddedId).id;
      match = 'top-id';
      counters.choiceId++;
    } else if (choiceSigTop.has(sig)) {
      resolvedId = choiceSigTop.get(sig);
      match = 'top-signature';
      counters.choiceSignature++;
    } else {
      if (!paperOnlyChoice.has(sig)) {
        const pid = 'pc-' + sha16(sig);
        paperOnlyChoice.set(sig, { ...item, id: pid });
      }
      resolvedId = paperOnlyChoice.get(sig).id;
      match = 'paper-only-shared';
      counters.choicePaperOnly++;
    }
    copyMap.push({ paper: paperName, slot: 'choice', index: idx, embeddedId, resolvedId, match, signature: sig, contentHash: hash });
    return String(resolvedId);
  }

  function resolveBig(item, paperName, slot, idx) {
    if (typeof item === 'string' || typeof item === 'number') {
      counters.bigAlreadyRef++;
      return String(item);
    }
    const embeddedId = item.id != null ? String(item.id) : null;
    const sig = norm(bigSignature(item));
    const hash = contentHash(item);
    let resolvedId, match;
    if (topBig.has(embeddedId)) {
      resolvedId = topBig.get(embeddedId).id;
      match = 'top-id';
      counters.bigId++;
    } else if (bigSigTop.has(sig)) {
      resolvedId = bigSigTop.get(sig);
      match = 'top-signature';
      counters.bigSignature++;
    } else {
      if (!paperOnlyBig.has(sig)) {
        const pid = 'pb-' + sha16(sig);
        paperOnlyBig.set(sig, { ...item, id: pid });
      }
      resolvedId = paperOnlyBig.get(sig).id;
      match = 'paper-only-shared';
      counters.bigPaperOnly++;
    }
    copyMap.push({ paper: paperName, slot: 'big', index: idx, embeddedId, resolvedId, match, signature: sig, contentHash: hash });
    return String(resolvedId);
  }

  papers.forEach((p, pi) => {
    const paperName = p.name || ('paper-' + pi);
    const questions = (p.questions || []).map((q, i) => resolveChoice(q, paperName, 'questions', i));
    const big = (p.big || []).map((b, i) => resolveBig(b, paperName, 'big', i));
    const meta = { ...p };
    delete meta.questions;
    delete meta.big;
    normalized.push({ ...meta, questions, big });
  });

  const paperOnlyChoiceArr = [...paperOnlyChoice.values()];
  const paperOnlyBigArr = [...paperOnlyBig.values()];

  writeJson(path.join(DATA, 'papers.normalized.json'), normalized);
  writeJson(path.join(DATA, 'paper-only-choice.json'), paperOnlyChoiceArr);
  writeJson(path.join(DATA, 'paper-only-big.json'), paperOnlyBigArr);

  const summary = {
    generatedAt: new Date().toISOString(),
    source: 'src/data/papers.json（只读保留）',
    papers: normalized.length,
    counters,
    paperOnlyChoice: paperOnlyChoiceArr.length,
    paperOnlyBig: paperOnlyBigArr.length,
    copyMapEntries: copyMap.length,
    byMatch: copyMap.reduce((acc, x) => { acc[x.match] = (acc[x.match] || 0) + 1; return acc; }, {}),
    map: copyMap,
  };
  writeJson(path.join(REPORT_DIR, 'paper-copy-round4.json'), summary);

  console.log('=== 套卷副本规范化 ===');
  console.log('套卷数:', normalized.length);
  console.log('选择题引用:', JSON.stringify(counters));
  console.log('大题引用:', JSON.stringify({ bigId: counters.bigId, bigSignature: counters.bigSignature, bigPaperOnly: counters.bigPaperOnly, bigAlreadyRef: counters.bigAlreadyRef }));
  console.log('paper-only 共享注册表: choice', paperOnlyChoiceArr.length, 'big', paperOnlyBigArr.length);
  console.log('映射条目:', copyMap.length, JSON.stringify(summary.byMatch));
}

main();
