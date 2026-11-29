'use strict';
/**
 * perf-measure.js — Web 端性能预算实测（Node 侧）。
 *
 * 输出 dist 分块体积、JSON 解析耗时、全量装载后查询/搜索/校验耗时，
 * 结果写入 artifacts/reports/perf-web.json，并在 stdout 打印对照预算的结论。
 * 浏览器首屏/网络耗时由浏览器冒烟步骤另行采集，不在本脚本内估算。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ART = process.env.CQ_ARTIFACTS || path.resolve(ROOT, '..', '..', 'artifacts');
const REPORT_DIR = path.join(ART, 'reports');

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function sizeOf(p) { return fs.statSync(p).size; }

function timeIt(fn) {
  const t0 = process.hrtime.bigint();
  const r = fn();
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  return { ms, result: r };
}

function main() {
  if (!fs.existsSync(DIST)) {
    console.error('dist 不存在，请先运行 node scripts/build.js');
    process.exit(1);
  }
  const files = walk(DIST).map(f => ({ rel: path.relative(DIST, f), bytes: sizeOf(f) }));
  const totalBytes = files.reduce((n, f) => n + f.bytes, 0);

  const byPrefix = {};
  for (const f of files) {
    const prefix = f.rel.split(path.sep)[0];
    byPrefix[prefix] = (byPrefix[prefix] || 0) + f.bytes;
  }

  // 数据解析耗时（模拟浏览器 JSON.parse 全部分块）
  const dataDir = path.join(ROOT, 'src', 'data');
  const dataFiles = walk(dataDir).filter(f => f.endsWith('.json'));
  let parseTotalMs = 0;
  const parsePerFile = [];
  const bag = {};
  for (const f of dataFiles) {
    const rel = path.relative(dataDir, f).replace(/\.json$/, '');
    const t0 = process.hrtime.bigint();
    bag[rel] = JSON.parse(fs.readFileSync(f, 'utf8'));
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    parseTotalMs += ms;
    parsePerFile.push({ file: rel, ms: +ms.toFixed(3), bytes: sizeOf(f) });
  }

  // 全量装载到 bank 后测纯逻辑耗时
  const { createBank } = require(path.join(ROOT, 'src', 'js', 'bank.js'));
  const bank = createBank();
  const manifest = bag['manifest'];
  bank.registerManifest(manifest);
  for (const s of manifest.subjects) bank.registerChoice(s.key, bag[`choice/${s.key}`]);
  bank.registerBig(bag['big']);
  bank.registerKnowledge(bag['knowledge']);
  bank.registerPapers(bag['papers']);

  const choice = bank.allChoice();
  const bench = {};
  bench.allFilter = +timeIt(() => bank.filterChoice({})).ms.toFixed(3);
  bench.catFilter = +timeIt(() => bank.filterChoice({ cat: 'c' })).ms.toFixed(3);
  bench.starFilter = +timeIt(() => bank.filterChoice({ onlyStar: true })).ms.toFixed(3);
  bench.searchPointer = +timeIt(() => bank.search('指针')).ms.toFixed(3);
  bench.searchArray = +timeIt(() => bank.search('数组')).ms.toFixed(3);
  bench.validate = +timeIt(() => bank.validate()).ms.toFixed(3);
  bench.stats = +timeIt(() => bank.stats()).ms.toFixed(3);

  // 预算（宽松阈值，避免把预算当承诺）
  const BUDGET = {
    indexHtmlBytes: 30 * 1024,
    jsTotalBytes: 300 * 1024,
    cssTotalBytes: 120 * 1024,
    fullParseMs: 500,
    singleQueryMs: 50,
    validateMs: 200,
  };
  const indexFile = files.find(f => f.rel === 'index.html');
  const jsBytes = byPrefix['js'] || 0;
  const cssBytes = byPrefix['css'] || 0;
  const budget = {
    indexHtmlOk: indexFile.bytes <= BUDGET.indexHtmlBytes,
    jsOk: jsBytes <= BUDGET.jsTotalBytes,
    cssOk: cssBytes <= BUDGET.cssTotalBytes,
    parseOk: parseTotalMs <= BUDGET.fullParseMs,
    queryOk: Math.max(bench.allFilter, bench.catFilter, bench.starFilter, bench.searchPointer, bench.searchArray) <= BUDGET.singleQueryMs,
    validateOk: bench.validate <= BUDGET.validateMs,
  };

  const report = {
    generatedAt: new Date().toISOString(),
    baselineBytes: 9301066,
    dist: {
      totalBytes,
      totalKiB: +(totalBytes / 1024).toFixed(1),
      fileCount: files.length,
      byPrefix,
      indexHtmlBytes: indexFile.bytes,
      files,
    },
    data: {
      choice: manifest.choiceTotal, big: manifest.bigTotal, knowledge: manifest.knowledgeTotal, papers: manifest.papersTotal,
      parseTotalMs: +parseTotalMs.toFixed(3),
      parsePerFile,
    },
    benchMs: bench,
    budget: BUDGET,
    budgetStatus: budget,
  };

  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.writeFileSync(path.join(REPORT_DIR, 'perf-web.json'), JSON.stringify(report, null, 2));

  console.log('=== Web 性能实测（Node 侧）===');
  console.log(`dist 总体积: ${totalBytes} 字节 (${(totalBytes / 1024).toFixed(1)} KiB), 文件 ${files.length} 个`);
  console.log(`index.html: ${indexFile.bytes} 字节; js: ${jsBytes} 字节; css: ${cssBytes} 字节`);
  console.log(`JSON 解析全量: ${parseTotalMs.toFixed(3)} ms`);
  console.log('纯逻辑耗时(ms):', JSON.stringify(bench));
  console.log('预算对照:', JSON.stringify(budget));
}

main();
