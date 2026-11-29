'use strict';
/**
 * bundle-gate.js — 应用外壳包体积门禁（第四轮）。
 *
 * 只统计应用外壳（HTML / JS / CSS），不把静态题库数据计入外壳预算；
 * 数据体积另由 perf-web.json 的 dist 总体积口径记录。任一外壳预算超限即退出码 1。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ART = process.env.CQ_ARTIFACTS || path.resolve(ROOT, '..', '..', 'artifacts');
const REPORT_DIR = path.join(ART, 'reports');

const BUDGET = {
  indexHtmlBytes: 30 * 1024,
  jsTotalBytes: 300 * 1024,
  cssTotalBytes: 120 * 1024,
  shellTotalBytes: 420 * 1024, // html + js + css 合计上限
};

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function main() {
  if (!fs.existsSync(DIST)) {
    console.error('dist 不存在，请先运行 node scripts/build.js');
    process.exit(1);
  }
  const files = walk(DIST).map(f => ({ rel: path.relative(DIST, f), bytes: fs.statSync(f).size }));
  const byPrefix = {};
  for (const f of files) {
    const prefix = f.rel.split(path.sep)[0];
    byPrefix[prefix] = (byPrefix[prefix] || 0) + f.bytes;
  }
  const indexFile = files.find(f => f.rel === 'index.html');
  const jsBytes = byPrefix.js || 0;
  const cssBytes = byPrefix.css || 0;
  const shellTotal = (indexFile ? indexFile.bytes : 0) + jsBytes + cssBytes;

  const status = {
    indexHtmlOk: (indexFile ? indexFile.bytes : 0) <= BUDGET.indexHtmlBytes,
    jsOk: jsBytes <= BUDGET.jsTotalBytes,
    cssOk: cssBytes <= BUDGET.cssTotalBytes,
    shellTotalOk: shellTotal <= BUDGET.shellTotalBytes,
  };
  const failed = Object.entries(status).filter(([, ok]) => !ok).map(([k]) => k);

  const report = {
    measuredAt: new Date().toISOString(),
    budget: BUDGET,
    measured: {
      indexHtmlBytes: indexFile ? indexFile.bytes : 0,
      jsTotalBytes: jsBytes,
      cssTotalBytes: cssBytes,
      shellTotalBytes: shellTotal,
      dataBytes: byPrefix.data || 0,
      fileCount: files.length,
    },
    status,
    ok: failed.length === 0,
  };

  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.writeFileSync(path.join(REPORT_DIR, 'bundle-round4.json'), JSON.stringify(report, null, 2));

  console.log('=== 外壳包体积门禁 ===');
  console.log(`index.html: ${report.measured.indexHtmlBytes} B; js: ${jsBytes} B; css: ${cssBytes} B; 外壳合计: ${shellTotal} B; 数据: ${report.measured.dataBytes} B`);
  if (failed.length) {
    console.error('❌ 包体积超预算：' + failed.join(', '));
    process.exit(1);
  }
  console.log(`✅ 包体积门禁通过：${Object.keys(status).length} 项外壳预算均在阈值内`);
}

main();
