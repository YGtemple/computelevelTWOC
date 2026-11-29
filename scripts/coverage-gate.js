'use strict';
/**
 * coverage-gate.js — 核心模块测试覆盖率门禁（第四轮）。
 *
 * 运行 node:test 内置覆盖率，解析文本报告；对可被 Node 直接 require 的核心模块
 * （bank / escape / store）设合理门槛，UI 装配模块由 jsdom/E2E 覆盖，不计入本门槛。
 * 测试本身失败或覆盖率低于阈值即退出码 1；结果写入 artifacts/reports/coverage-round4.json。
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ART = process.env.CQ_ARTIFACTS || path.resolve(ROOT, '..', '..', 'artifacts');
const REPORT_DIR = path.join(ART, 'reports');

const CORE = ['bank.js', 'escape.js', 'store.js'];
const THRESHOLD = { lines: 80, branches: 60, functions: 60 };
const AGG_THRESHOLD = { lines: 70, branches: 55, functions: 55 };

function parseReport(text) {
  const perFile = {};
  let aggregate = null;
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*#?\s*([\w./-]+\.js)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|/);
    if (m) {
      perFile[m[1]] = { lines: +m[2], branches: +m[3], functions: +m[4] };
      continue;
    }
    const a = line.match(/^\s*#?\s*all files\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|/);
    if (a) aggregate = { lines: +a[1], branches: +a[2], functions: +a[3] };
  }
  return { perFile, aggregate };
}

function main() {
  const testRun = spawnSync(process.execPath, [
    '--test', '--experimental-test-coverage',
    'tests/*.test.js', 'tests/integration/*.test.js',
  ], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });

  const out = (testRun.stdout || '') + (testRun.stderr || '');
  if (testRun.status !== 0) {
    fs.writeFileSync(path.join(REPORT_DIR, 'coverage-round4.json'), JSON.stringify({ ok: false, error: '测试执行失败', tail: out.slice(-2000) }, null, 2));
    console.error('❌ 覆盖率门禁：测试执行失败');
    process.exit(1);
  }

  const { perFile, aggregate } = parseReport(out);
  const core = {};
  const failures = [];
  for (const file of CORE) {
    const entry = Object.entries(perFile).find(([name]) => name.endsWith(file));
    const stats = entry ? entry[1] : null;
    core[file] = stats;
    if (!stats) { failures.push(`${file} 未出现在覆盖率报告`); continue; }
    for (const k of Object.keys(THRESHOLD)) {
      if (stats[k] < THRESHOLD[k]) failures.push(`${file} ${k} ${stats[k]} < ${THRESHOLD[k]}`);
    }
  }
  if (aggregate) {
    for (const k of Object.keys(AGG_THRESHOLD)) {
      if (aggregate[k] < AGG_THRESHOLD[k]) failures.push(`all files ${k} ${aggregate[k]} < ${AGG_THRESHOLD[k]}`);
    }
  } else {
    failures.push('未解析到汇总覆盖率');
  }

  const report = {
    measuredAt: new Date().toISOString(),
    threshold: { core: THRESHOLD, aggregate: AGG_THRESHOLD },
    core, aggregate,
    ok: failures.length === 0,
    failures,
  };
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.writeFileSync(path.join(REPORT_DIR, 'coverage-round4.json'), JSON.stringify(report, null, 2));

  console.log('=== 覆盖率门禁 ===');
  console.log('核心模块:', JSON.stringify(core));
  console.log('汇总:', JSON.stringify(aggregate));
  if (failures.length) {
    console.error('❌ 覆盖率未达标：' + failures.join('; '));
    process.exit(1);
  }
  console.log('✅ 覆盖率门禁通过：核心模块与汇总均在阈值内');
}

main();
