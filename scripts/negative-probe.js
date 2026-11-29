'use strict';
/**
 * negative-probe.js — 门禁负例验证（第五轮）。
 *
 * 目的：证明所有写出 `ok` 结论的门禁在结论为假时会以退出码 1 失败关闭，
 * 而不是只打印告警继续退出 0。
 *
 * 做法：
 *  1. 构造一份含结构异常的临时题库夹具（重复 id / 空题干 / 选项非法 / 答案越界 /
 *     大题空题干），通过 CQ_DATA_DIR 指给真实完整性门禁 `integrity-measure-r4.js`，
 *     断言其退出码为 1；再用真实源数据跑一遍，断言退出码为 0。
 *  2. 静态扫描各门禁脚本：凡产出 `ok`/`failures` 结论者，文件内必须含 `process.exit(1)`。
 *  结果写入 artifacts/reports/negative-probe-round5.json；任一项预期不符即退出 1。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ART = process.env.CQ_ARTIFACTS || path.resolve(ROOT, '..', '..', 'artifacts');
const REPORT_DIR = path.join(ART, 'reports');
fs.mkdirSync(REPORT_DIR, { recursive: true });

const GATES = [
  'integrity-measure-r4.js', 'coverage-gate.js', 'bundle-gate.js', 'perf-gate.js',
  'a11y-check.js', 'csp-audit.js',
];
// e2e 基线门禁在 tests/e2e 下
const E2E_GATES = ['list-baseline.js'];

function runGate(rel, env) {
  const full = path.join(ROOT, rel);
  const r = spawnSync(process.execPath, [full], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { exitCode: r.status, stdout: (r.stdout || ''), stderr: (r.stderr || ''),
    combined: ((r.stdout || '') + '\n' + (r.stderr || '')).trim() };
}

function buildFixture(dir) {
  fs.mkdirSync(path.join(dir, 'choice'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
    choiceTotal: 3, bigTotal: 2, knowledgeTotal: 0, papersTotal: 0,
    subjects: [{ key: 'x', name: '负例科目', icon: '🧪', color: '#888', count: 3 }],
  }));
  // 故意埋入五类选择题结构异常 + 一条合法题作对照
  fs.writeFileSync(path.join(dir, 'choice', 'x.json'), JSON.stringify([
    { id: 'dup', q: '重复 id', opts: ['A', 'B'], ans: 'A', cat: 'x' },
    { id: 'dup', q: '重复 id 第二条', opts: ['A', 'B'], ans: 'B', cat: 'x' },
    { id: 'no-text', q: '', opts: ['A', 'B'], ans: 'A', cat: 'x' },
    { id: 'bad-opts', q: '选项数量非法', opts: ['仅一个'], ans: 'A', cat: 'x' },
    { id: 'bad-ans', q: '答案字母非法', opts: ['A', 'B'], ans: 'Z', cat: 'x' },
    { id: 'out-range', q: '答案越界', opts: ['A', 'B'], ans: 'C', cat: 'x' },
  ]));
  // 大题空题干（validate 的 bigMissingQuestion 计入失败）
  fs.writeFileSync(path.join(dir, 'big.json'), JSON.stringify([
    { id: 'big-ok', title: '有题干大题', question: '题干内容', answer: '参考答案', analysis: '解析' },
    { id: 'big-empty', title: '', question: '', answer: '', analysis: '' },
  ]));
  fs.writeFileSync(path.join(dir, 'knowledge.json'), '[]');
  fs.writeFileSync(path.join(dir, 'papers.normalized.json'), '[]');
  fs.writeFileSync(path.join(dir, 'paper-only-choice.json'), '[]');
  fs.writeFileSync(path.join(dir, 'paper-only-big.json'), '[]');
}

const report = { measuredAt: new Date().toISOString(), integrityNegative: null, integrityClean: null, gateExitCoverage: {}, ok: false };

// 1. 负例夹具 → 完整性门禁必须 exit 1
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'cq-negative-'));
buildFixture(fixture);
const negativeArt = fs.mkdtempSync(path.join(os.tmpdir(), 'cq-negative-art-'));
const neg = runGate('scripts/integrity-measure-r4.js', { CQ_DATA_DIR: fixture, CQ_ARTIFACTS: negativeArt });
report.integrityNegative = { exitCode: neg.exitCode, expected: 1, failClosed: neg.exitCode === 1, tail: neg.combined.split('\n').slice(-4).join(' | ') };

// 2. 真实源数据 → 完整性门禁必须 exit 0
const cleanArt = fs.mkdtempSync(path.join(os.tmpdir(), 'cq-clean-art-'));
const clean = runGate('scripts/integrity-measure-r4.js', { CQ_ARTIFACTS: cleanArt, CQ_DATA_DIR: '' });
report.integrityClean = { exitCode: clean.exitCode, expected: 0, passOpen: clean.exitCode === 0, tail: clean.combined.split('\n').slice(-4).join(' | ') };

// 3. 静态覆盖：各门禁脚本必须含 process.exit(1)
const allGates = [...GATES.map(g => path.join('scripts', g)), ...E2E_GATES.map(g => path.join('tests/e2e', g))];
for (const rel of allGates) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  report.gateExitCoverage[rel] = { hasExit1: /process\.exit\(1\)/.test(src) };
}

const failures = [];
if (!report.integrityNegative.failClosed) failures.push(`负例门禁未关闭（exit=${report.integrityNegative.exitCode}）`);
if (!report.integrityClean.passOpen) failures.push(`真实数据门禁未通过（exit=${report.integrityClean.exitCode}）`);
for (const [rel, v] of Object.entries(report.gateExitCoverage)) {
  if (!v.hasExit1) failures.push(`${rel} 缺少 process.exit(1) 失败关闭路径`);
}
report.ok = failures.length === 0;
report.failures = failures;

fs.writeFileSync(path.join(REPORT_DIR, 'negative-probe-round5.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ negative: report.integrityNegative, clean: report.integrityClean, gateExitCoverage: report.gateExitCoverage, ok: report.ok }, null, 2));
if (!report.ok) { console.error('❌ 负例验证未通过：' + failures.join('；')); process.exit(1); }
console.log('✅ 门禁负例验证通过：异常夹具 exit 1，真实数据 exit 0，各门禁均有失败关闭路径');
