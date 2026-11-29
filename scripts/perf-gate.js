/**
 * perf-gate.js — 性能预算门禁：先跑 perf-measure.js 生成实测报告，再断言全部预算通过。
 * 任一预算超限即退出码 1；不把预算当承诺，阈值见 perf-measure.js 的 BUDGET。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ART = process.env.CQ_ARTIFACTS || path.resolve(ROOT, '..', '..', 'artifacts');
const REPORT = path.join(ART, 'reports', 'perf-web.json');

const measure = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'perf-measure.js')], {
  encoding: 'utf8', stdio: 'inherit',
});
if (measure.status !== 0) {
  console.error('❌ 性能实测执行失败');
  process.exit(1);
}

if (!fs.existsSync(REPORT)) {
  console.error('❌ 缺少性能报告：' + path.relative(ROOT, REPORT));
  process.exit(1);
}

const report = JSON.parse(fs.readFileSync(REPORT, 'utf8'));
const status = report.budgetStatus || {};
const failed = Object.entries(status).filter(([, ok]) => !ok);

if (failed.length) {
  console.error('❌ 性能预算未通过：');
  for (const [key] of failed) console.error('  - ' + key);
  process.exit(1);
}

console.log(`✅ 性能门禁通过：${Object.keys(status).length} 项预算全部在阈值内`);
