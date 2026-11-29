'use strict';
/**
 * list-baseline.js — 长列表策略基线实测（第五轮）。
 *
 * 策略：各列表按更小的固定页大小分页渲染（big 20 / papers 12 / book 20 / special 18 /
 * knowledge 15），刷题页一次只渲染当前题，不一次性挂载全量题卡；本轮仍不引入虚拟滚动，
 * 以多采样基线门禁兜底。
 *
 * 采样：每个视图连续 5 次访问采样 DOM 节点数、单页条目数、JS 堆用量；长任务（>50ms）
 * 全程记录。按视图给出 min / median / max，汇总取各次各视图最大值对照保守阈值，阈值相对
 * 实测留足余量。超限或出现 console 错误即退出码 1。
 *
 * 前置：先 `node scripts/build.js`。结果写入 artifacts/reports/list-baseline-round4.json。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
function optionalRequire(name, fallbackPath) {
  try { return require(name); } catch { return require(fallbackPath); }
}
const puppeteer = optionalRequire('puppeteer-core', '/opt/runtime/nodejs/node_modules/puppeteer-core');

const ROOT = path.resolve(__dirname, '..', '..');
const DIST = path.join(ROOT, 'dist');
const ART = process.env.CQ_ARTIFACTS || path.resolve(ROOT, '..', '..', 'artifacts');
const REPORT_DIR = path.join(ART, 'reports');
const CHROME = process.env.CHROME_BIN || '/usr/local/bin/chromium';
const PASSES = 5;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

// 保守阈值：单页条目上限大于最大页大小(20)并含分页/徽标辅助节点；堆/节点/长任务相对实测留余量。
const THRESHOLD = { maxNodes: 1200, heapMB: 60, maxItemCount: 24, longTaskMs: 180 };

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rel = decodeURIComponent(req.url.split('?')[0].replace(/^\/+/, '')) || 'index.html';
      const file = path.join(DIST, rel);
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('n'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}/` }));
  });
}

const VIEWS = [
  { label: 'home', nav: null, selector: '#homeSpecial' },
  { label: 'special', nav: 'special', selector: '#specialList' },
  { label: 'papers', nav: 'papers', selector: '#papersList' },
  { label: 'big-answered', nav: 'big', selector: '#bigList', bigView: 'answered' },
  { label: 'big-self', nav: 'big', selector: '#bigList', bigView: 'self' },
  { label: 'knowledge', nav: 'knowledge', selector: '#knowledgeList' },
];

async function navView(page, view) {
  if (view.nav) {
    await page.evaluate((p) => {
      const el = document.querySelector(`[data-action="switchPage"][data-page="${p}"]`);
      if (el) el.click();
    }, view.nav);
    await new Promise(r => setTimeout(r, 120));
  }
  if (view.bigView) {
    await page.evaluate((v) => {
      const t = document.querySelector(`[data-action="setBigView"][data-view="${v}"]`);
      if (t) t.click();
    }, view.bigView);
    await new Promise(r => setTimeout(r, 120));
  }
}

async function sample(page, view) {
  return page.evaluate((sel) => {
    const nodes = document.querySelectorAll('*').length;
    const list = document.querySelector(sel);
    const items = list ? [...list.children].filter(c => !c.classList.contains('list-pager')).length : 0;
    const heap = performance.memory ? performance.memory.usedJSHeapSize : null;
    return { nodes, items, heapBytes: heap };
  }, view.selector).then(d => ({ label: view.label, ...d, heapMB: d.heapBytes ? +(d.heapBytes / 1024 / 1024).toFixed(2) : null }));
}

const median = (arr) => {
  const a = [...arr].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : +((a[mid - 1] + a[mid]) / 2).toFixed(2);
};
const stat = (arr) => ({ min: Math.min(...arr), median: median(arr), max: Math.max(...arr) });

async function main() {
  if (!fs.existsSync(DIST)) throw new Error('dist/ 不存在，请先 node scripts/build.js');
  const { server, baseUrl } = await startServer();
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.evaluateOnNewDocument(() => {
    window.__longtasks = [];
    if ('PerformanceObserver' in window) {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__longtasks.push({ duration: entry.duration, start: entry.startTime });
      }).observe({ entryTypes: ['longtask'] });
    }
  });

  const perPass = [];
  const byView = {};
  const longtasks = [];
  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('sbTotal')?.textContent !== '–', { timeout: 5000 });

    for (let pass = 1; pass <= PASSES; pass++) {
      const passSamples = [];
      for (const view of VIEWS) {
        await navView(page, view);
        const s = await sample(page, view);
        passSamples.push(s);
        (byView[s.label] = byView[s.label] || { nodes: [], items: [], heapMB: [] });
        byView[s.label].nodes.push(s.nodes);
        byView[s.label].items.push(s.items);
        if (s.heapMB != null) byView[s.label].heapMB.push(s.heapMB);
      }
      const tasks = await page.evaluate(() => (window.__longtasks || []).map(t => +t.duration.toFixed(1)));
      longtasks.push(...tasks);
      perPass.push({ pass, samples: passSamples });
    }

    const viewStats = Object.entries(byView).map(([label, v]) => ({
      label,
      nodes: stat(v.nodes),
      items: stat(v.items),
      heapMB: v.heapMB.length ? stat(v.heapMB) : null,
    }));

    const allNodes = Object.values(byView).flatMap(v => v.nodes);
    const allItems = Object.values(byView).flatMap(v => v.items);
    const allHeap = Object.values(byView).flatMap(v => v.heapMB);
    const maxNodes = Math.max(...allNodes);
    const maxItems = Math.max(...allItems);
    const maxHeap = Math.max(...allHeap);
    const maxTask = longtasks.length ? Math.max(...longtasks) : 0;

    const failures = [];
    if (maxNodes > THRESHOLD.maxNodes) failures.push(`DOM 节点 ${maxNodes} > ${THRESHOLD.maxNodes}`);
    if (maxHeap > THRESHOLD.heapMB) failures.push(`堆用量 ${maxHeap}MB > ${THRESHOLD.heapMB}MB`);
    if (maxItems > THRESHOLD.maxItemCount) failures.push(`单页条目 ${maxItems} > ${THRESHOLD.maxItemCount}`);
    if (maxTask > THRESHOLD.longTaskMs) failures.push(`长任务 ${maxTask}ms > ${THRESHOLD.longTaskMs}ms`);
    if (consoleErrors.length) failures.push('console 错误: ' + consoleErrors.join(' | '));

    const report = {
      measuredAt: new Date().toISOString(),
      passes: PASSES,
      strategy: '固定分页渲染（未一次性挂载全量题卡）；刷题页单题渲染；本轮不引入虚拟滚动，以 5 次采样基线门禁兜底',
      thresholds: THRESHOLD,
      viewStats,
      perPass,
      summary: {
        maxNodes, maxHeapMB: +maxHeap.toFixed(2), maxItems,
        maxLongtaskMs: +maxTask.toFixed(1), longtaskCount: longtasks.length,
        nodes: stat(allNodes), items: stat(allItems), heapMB: stat(allHeap),
        longtaskMs: longtasks.length ? stat(longtasks) : { min: 0, median: 0, max: 0 },
      },
      ok: failures.length === 0,
      failures,
    };
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    fs.writeFileSync(path.join(REPORT_DIR, 'list-baseline-round4.json'), JSON.stringify(report, null, 2));

    console.log('=== 长列表基线（5 次采样 min/median/max）===');
    for (const v of viewStats) console.log(`  ${v.label}: 节点 ${JSON.stringify(v.nodes)} 条目 ${JSON.stringify(v.items)} 堆 ${JSON.stringify(v.heapMB)}`);
    console.log('汇总:', JSON.stringify(report.summary));
    if (failures.length) { console.error('❌ 长列表基线未达标：' + failures.join('; ')); process.exit(1); }
    console.log('✅ 长列表基线门禁通过');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(e => { console.error(e); process.exit(1); });
