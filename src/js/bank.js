/**
 * bank.js — 题库注册、查询、筛选、搜索、统计与完整性校验（纯逻辑，无 DOM）。
 *
 * 数据按科目分块懒加载：registerChoice(cat, arr) 注入对应科目块；
 * 未加载的科目不计入已加载集合。嵌入式副本（套卷自带题目/大题）登记到旁路索引，
 * 顶层题库缺失时回退命中，与基线行为保持一致。
 */
'use strict';

function createBank() {
  const registry = {
    manifest: null,
    choiceByCat: new Map(),   // cat -> array
    choiceIndex: new Map(),   // id(string) -> question
    big: [],
    bigIndex: new Map(),
    knowledge: [],
    papers: [],
    embeddedChoice: new Map(),// id -> question（套卷内嵌副本）
    embeddedBig: new Map(),    // id -> big（套卷内嵌副本）
    excluded: [],              // 按规则排除的题目：{id, kind, reason, raw}
    rawBigCount: 0,            // 载入的大题原始条数（过滤前）
  };

  function registerManifest(manifest) { registry.manifest = manifest; }

  function registerChoice(cat, arr) {
    registry.choiceByCat.set(cat, arr);
    for (const q of arr) registry.choiceIndex.set(String(q.id), q);
  }

  /** 大题是否可展示：题干与标题均为空的条目不进入列表，避免渲染空卡片。 */
  function bigUsable(b) {
    return !!(b && ((b.title && String(b.title).trim()) || (b.question && String(b.question).trim())));
  }

  function registerBig(arr) {
    registry.rawBigCount = (arr || []).length;
    registry.big = [];
    registry.bigIndex.clear();
    registry.excluded = registry.excluded.filter(x => x.kind !== 'big');
    for (const b of (arr || [])) {
      if (bigUsable(b)) {
        registry.big.push(b);
        registry.bigIndex.set(String(b.id), b);
      } else {
        registry.excluded.push({ id: String(b.id), kind: 'big', reason: 'empty-question', raw: b });
      }
    }
  }

  function registerKnowledge(arr) { registry.knowledge = arr; }

  function registerPapers(papers) {
    registry.papers = papers;
    registry.embeddedChoice.clear();
    registry.embeddedBig.clear();
    for (const p of papers) {
      for (const q of (p.questions || [])) {
        // 规范化后的套卷以共享 ID 引用（字符串）；仅兼容旧格式的内嵌对象副本。
        if (q && typeof q === 'object' && q.id != null && !registry.choiceIndex.has(String(q.id))) {
          registry.embeddedChoice.set(String(q.id), q);
        }
      }
      for (const b of (p.big || [])) {
        if (b && typeof b === 'object' && b.id != null && !registry.bigIndex.has(String(b.id))) {
          registry.embeddedBig.set(String(b.id), b);
        }
      }
    }
  }

  /** 规范化构建：顶层题库无法命中的套卷副本集中登记到旁路共享注册表。 */
  function registerPaperOnlyChoice(arr) {
    for (const q of (arr || [])) registry.embeddedChoice.set(String(q.id), q);
  }

  function registerPaperOnlyBig(arr) {
    for (const b of (arr || [])) registry.embeddedBig.set(String(b.id), b);
  }

  function allChoice() {
    const out = [];
    for (const arr of registry.choiceByCat.values()) out.push(...arr);
    return out;
  }

  /** 选择题去重签名：题干 + 选项 + 答案归一化（空白折叠）。 */
  function questionSignature(q) {
    return [q.q, (q.opts || []).join('|'), q.ans].join('||').replace(/\s+/g, '');
  }

  /** 重复签名台账：返回每组重复件的 id 列表；原始题目不删除。 */
  function duplicateGroups() {
    const sigs = new Map();
    for (const q of allChoice()) {
      const sig = questionSignature(q);
      if (!sigs.has(sig)) sigs.set(sig, []);
      sigs.get(sig).push(String(q.id));
    }
    return [...sigs.values()].filter(ids => ids.length > 1).map(ids => ({ ids, count: ids.length }));
  }

  /** 去重视图：按签名每组保留首条；台账与原始注册表保持不变。 */
  function deduplicatedChoice() {
    const seen = new Set();
    const out = [];
    for (const q of allChoice()) {
      const sig = questionSignature(q);
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push(q);
    }
    return out;
  }

  /** 大题是否收录参考答案（answer / answer_code）；仅缺解析不计为有答案。 */
  function bigAnswered(b) { return !!(b && (b.answer || b.answer_code)); }

  function loadedCats() { return [...registry.choiceByCat.keys()]; }

  function findQuestion(id) {
    const key = String(id);
    return registry.choiceIndex.get(key) || registry.embeddedChoice.get(key) || null;
  }

  function findBig(id) {
    const key = String(id);
    return registry.bigIndex.get(key) || registry.embeddedBig.get(key) || null;
  }

  /** 按条件筛选选择题。ids 为记录过答题/收藏的 id 集合时可做错题/收藏过滤。 */
  function filterChoice(options) {
    const opt = options || {};
    let list = allChoice();
    if (opt.cat && opt.cat !== 'all') list = list.filter(q => q.cat === opt.cat);
    if (opt.tag) list = list.filter(q => Array.isArray(q.tags) && q.tags.includes(opt.tag));
    if (opt.freq) list = list.filter(q => q.frequency === opt.freq);
    if (opt.onlyStar) list = list.filter(q => !!q.is_star);
    if (opt.ids instanceof Set) list = list.filter(q => idsHas(q.id, opt.ids));
    if (opt.excludeIds instanceof Set) list = list.filter(q => !idsHas(q.id, opt.excludeIds));
    if (opt.keyword) {
      const kw = opt.keyword.toLowerCase();
      list = list.filter(q => questionMatches(q, kw));
    }
    return list;
  }

  function idsHas(id, set) { return set.has(String(id)); }

  function questionMatches(q, kw) {
    const hay = [q.q, ...(q.opts || []), q.exp, (q.code || ''), (q.tags || []).join(' '), q.frequency || '']
      .join(' ').toLowerCase();
    return hay.includes(kw);
  }

  /** 跨选择题/大题/知识点的关键词搜索，返回结构化结果分组。 */
  function search(keyword) {
    const kw = String(keyword || '').trim().toLowerCase();
    if (!kw) return { choice: [], big: [], knowledge: [] };
    return {
      choice: allChoice().filter(q => questionMatches(q, kw)),
      big: registry.big.filter(b => [b.question, b.title, b.analysis, b.code].join(' ').toLowerCase().includes(kw)),
      knowledge: registry.knowledge.filter(k => [k.name, k.summary, k.content, (k.tips || []).join(' ')].join(' ').toLowerCase().includes(kw)),
    };
  }

  /** 题量统计：已加载选择题数、大题、知识点、套卷；清单题量来自 manifest。 */
  function stats(records) {
    const choice = allChoice();
    const byCat = {};
    for (const q of choice) byCat[q.cat] = (byCat[q.cat] || 0) + 1;
    const ansDist = {};
    for (const q of choice) ansDist[q.ans] = (ansDist[q.ans] || 0) + 1;
    const out = {
      choiceLoaded: choice.length,
      big: registry.big.length,
      knowledge: registry.knowledge.length,
      papers: registry.papers.length,
      byCat,
      answerDistribution: ansDist,
    };
    if (records) {
      out.answered = Object.keys(records.answered || {}).length;
      out.wrongs = (records.wrongs || []).length;
      out.favorites = (records.favorites || []).length;
    }
    return out;
  }

  /** 完整性校验：返回异常清单（不修改数据）。 */
  function validate() {
    const choice = allChoice();
    const anomalies = {
      duplicateIds: [],
      missingQuestionText: [],
      invalidOptions: [],
      invalidAnswer: [],
      answerOutOfRange: [],
      duplicateSignatureGroups: 0,
    };
    const seen = new Map();
    const signatures = new Map();
    for (const q of choice) {
      const key = String(q.id);
      if (seen.has(key)) anomalies.duplicateIds.push(key);
      seen.set(key, true);
      if (!q.q) anomalies.missingQuestionText.push(key);
      if (!Array.isArray(q.opts) || q.opts.length < 2 || q.opts.length > 6) anomalies.invalidOptions.push(key);
      if (!'ABCD'.includes(q.ans)) anomalies.invalidAnswer.push(key);
      const idx = q.ans ? q.ans.charCodeAt(0) - 65 : -1;
      if (Array.isArray(q.opts) && (idx < 0 || idx >= q.opts.length)) anomalies.answerOutOfRange.push(key);
      const sig = [q.q, (q.opts || []).join('|'), q.ans].join('||').replace(/\s+/g, '');
      if (!signatures.has(sig)) signatures.set(sig, []);
      signatures.get(sig).push(key);
    }
    anomalies.duplicateSignatureGroups = [...signatures.values()].filter(v => v.length > 1).length;
    anomalies.bigExcluded = registry.excluded.filter(x => x.kind === 'big').map(x => x.id);
    anomalies.bigMissingQuestion = registry.big
      .filter(b => !b.title && !b.question)
      .map(b => String(b.id));
    anomalies.bigMissingAnswer = registry.big.filter(b => !b.answer && !b.answer_code).map(b => String(b.id));
    anomalies.bigMissingAnalysis = registry.big.filter(b => !b.analysis).map(b => String(b.id));
    anomalies.ok = anomalies.duplicateIds.length === 0 &&
      anomalies.missingQuestionText.length === 0 &&
      anomalies.invalidOptions.length === 0 &&
      anomalies.invalidAnswer.length === 0 &&
      anomalies.answerOutOfRange.length === 0 &&
      anomalies.bigMissingQuestion.length === 0;
    return anomalies;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function bigWithAnswer() { return registry.big.filter(b => bigAnswered(b)); }

  function bigWithoutAnswer() { return registry.big.filter(b => !bigAnswered(b)); }

  return {
    registerManifest, registerChoice, registerBig, registerKnowledge, registerPapers,
    registerPaperOnlyChoice, registerPaperOnlyBig,
    allChoice, loadedCats, findQuestion, findBig, filterChoice, search, stats, validate, shuffle,
    bigUsable, bigWithAnswer, bigWithoutAnswer, bigAnswered,
    questionSignature, duplicateGroups, deduplicatedChoice,
    registry,
  };
}

const bank = createBank();
if (typeof window !== 'undefined') window.CQ_BANK = bank;
if (typeof module !== 'undefined' && module.exports) module.exports = { createBank, bank };
