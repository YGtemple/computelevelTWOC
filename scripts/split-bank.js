/**
 * split-bank.js — 把基线单文件 HTML 内联题库拆分为按科目组织的 JSON 数据块。
 *
 * 只读基线 HTML，输出到 src/data/：
 *   choice/<cat>.json   选择题按科目分块（懒加载单位）
 *   big.json            大题（情景/填空/修改/设计/网络）
 *   knowledge.json      知识点速记
 *   papers.json         真题套卷（含内嵌副本，保持原结构）
 *   manifest.json       科目元数据与实测题量清单（替代硬编码旧口径）
 *
 * 题库资产字段原样保留，不删题、不改答案；只做容器拆分。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { extractArray } = require('./lib/extract');

const ROOT = path.resolve(__dirname, '..');
const BASELINE = process.argv[2] || path.join(ROOT, '..', '..', 'artifacts', 'baseline', 'index.html');
const OUT = path.join(ROOT, 'src', 'data');

const SUBJECTS = [
  { key: 'c', name: 'C语言', icon: '📘', color: '#2563eb' },
  { key: 'java', name: 'Java', icon: '☕', color: '#b07d2b' },
  { key: 'python', name: 'Python', icon: '🐍', color: '#3776ab' },
  { key: 'network', name: '计算机网络', icon: '🌐', color: '#16a34a' },
  { key: 'linux', name: 'Linux', icon: '🐧', color: '#c2410c' },
  { key: 'ms1', name: 'Word', icon: '📝', color: '#1d4ed8' },
  { key: 'ms2', name: 'Excel', icon: '📊', color: '#15803d' },
  { key: 'wps1', name: 'WPS Office', icon: '📄', color: '#0e7490' },
  { key: 'public', name: '公共基础', icon: '📚', color: '#7c3aed' },
  { key: 'other', name: '其他/综合', icon: '📋', color: '#64748b' },
];

function writeJson(rel, data) {
  const full = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(data));
}

function main() {
  const html = fs.readFileSync(BASELINE, 'utf8');
  const QUESTIONS = extractArray(html, 'QUESTIONS');
  const BIG = extractArray(html, 'BIG_QUESTIONS');
  const KNOWLEDGE = extractArray(html, 'KNOWLEDGE');
  const PAPERS = extractArray(html, 'PAPERS');

  // 1. 选择题按科目分块
  const byCat = {};
  for (const q of QUESTIONS) {
    (byCat[q.cat] = byCat[q.cat] || []).push(q);
  }
  const manifestSubjects = SUBJECTS.map(s => {
    const arr = byCat[s.key] || [];
    writeJson(path.join('choice', s.key + '.json'), arr);
    return { key: s.key, name: s.name, icon: s.icon, color: s.color, count: arr.length };
  });
  // 兜底：把未在 SUBJECTS 登记的科目也落盘，避免丢题
  for (const cat of Object.keys(byCat)) {
    if (!SUBJECTS.some(s => s.key === cat)) {
      writeJson(path.join('choice', cat + '.json'), byCat[cat]);
      manifestSubjects.push({ key: cat, name: cat, icon: '📋', color: '#64748b', count: byCat[cat].length });
    }
  }

  writeJson('big.json', BIG);
  writeJson('knowledge.json', KNOWLEDGE);
  writeJson('papers.json', PAPERS);

  const manifest = {
    version: 'v4.0',
    generatedFrom: path.basename(BASELINE),
    choiceTotal: QUESTIONS.length,
    bigTotal: BIG.length,
    knowledgeTotal: KNOWLEDGE.length,
    papersTotal: PAPERS.length,
    subjects: manifestSubjects,
    generatedAt: new Date().toISOString(),
  };
  writeJson('manifest.json', manifest);

  console.log('拆分完成：选择题', QUESTIONS.length, '大题', BIG.length,
    '知识点', KNOWLEDGE.length, '套卷', PAPERS.length);
  for (const s of manifestSubjects) console.log('  choice/' + s.key + '.json', s.count);
}

main();
