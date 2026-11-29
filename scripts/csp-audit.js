'use strict';
/**
 * csp-audit.js — 严格 CSP 浏览器复核（第四轮）。
 *
 * 对分块 dist/ 与单文件 dist-single/ 分别在真实 Chromium 下加载，遍历主页与主要
 * 列表/详情视图（触发受控类切换、侧边色条、进度分桶），采集三类违规信号：
 *   1. console 中被 CSP 拦截的报错（"Refused to …" / "Content Security Policy"）；
 *   2. window 上的 securitypolicyviolation 事件（directive / blockedURI）；
 *   3. 未捕获页面错误 pageerror。
 * 同时静态核对两份产物的 CSP meta：script-src / style-src 均不得含 unsafe-inline。
 * 任一违规即退出码 1；结果写入 artifacts/reports/csp-audit-round4.json。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
function optionalRequire(name, fallbackPath) {
  try { return require(name); } catch { return require(fallbackPath); }
}
const puppeteer = optionalRequire('puppeteer-core', '/opt/runtime/nodejs/node_modules/puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const ART = process.env.CQ_ARTIFACTS || path.resolve(ROOT, '..', '..', 'artifacts');
const REPORT_DIR = path.join(ART, 'reports');
const CHROME = process.env.CHROME_BIN || '/usr/local/bin/chromium';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

function startServer(dir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rel = decodeURIComponent(req.url.split('?')[0].replace(/^\/+/, '')) || 'index.html';
      const file = path.join(dir, rel);
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('n'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}/` }));
  });
}

function staticCsp(indexHtml) {
  const csp = (indexHtml.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  return {
    raw: csp,
    scriptUnsafeInline: /script-src[^;]*'unsafe-inline'/.test(csp),
    styleUnsafeInline: /style-src[^;]*'unsafe-inline'/.test(csp),
    inlineStyleAttr: /style="[^"]*"/.test(indexHtml),
  };
}

const NAV_FLOW = ['special', 'papers', 'big', 'knowledge'];

async function auditProduct(browser, dir, label) {
  const indexHtml = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const staticCspReport = staticCsp(indexHtml);
  const { server, baseUrl } = await startServer(dir);
  const result = { label, dir: path.relative(ROOT, dir), csp: staticCspReport,
    consoleErrors: [], cspConsole: [], pageErrors: [], violations: [], nav: [] };
  const page = await browser.newPage();
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    result.consoleErrors.push(text);
    if (/content security policy|refused to (load|apply|execute|inline)|unsafe-inline/i.test(text)) result.cspConsole.push(text);
  });
  page.on('pageerror', (e) => result.pageErrors.push(e.message));
  await page.evaluateOnNewDocument(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__cspViolations.push({
        effectiveDirective: e.effectiveDirective,
        blockedURI: e.blockedURI,
        lineNumber: e.lineNumber,
        sourceFile: (e.sourceFile || '').slice(-80),
      });
    });
  });

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('sbTotal')?.textContent !== '–', { timeout: 5000 });
    result.nav.push('home');
    for (const target of NAV_FLOW) {
      await page.evaluate((p) => {
        const el = document.querySelector(`[data-action="switchPage"][data-page="${p}"]`);
        if (el) el.click();
      }, target);
      await new Promise(r => setTimeout(r, 120));
      result.nav.push(target);
    }
    // 触发大题分层切换（受控类 / 徽标渲染）
    await page.evaluate(() => {
      const t = document.querySelector('[data-action="setBigView"][data-view="self"]');
      if (t) t.click();
    });
    await new Promise(r => setTimeout(r, 120));
    result.nav.push('big-self');

    result.violations = await page.evaluate(() => window.__cspViolations || []);
  } finally {
    await page.close();
    server.close();
  }

  result.ok = !staticCspReport.scriptUnsafeInline && !staticCspReport.styleUnsafeInline &&
    !staticCspReport.inlineStyleAttr && result.cspConsole.length === 0 &&
    result.violations.length === 0 && result.pageErrors.length === 0;
  return result;
}

async function main() {
  const products = [
    { dir: path.join(ROOT, 'dist'), label: 'chunked' },
    { dir: path.join(ROOT, 'dist-single'), label: 'single' },
  ].filter(p => fs.existsSync(path.join(p.dir, 'index.html')));

  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const reports = [];
  try {
    for (const p of products) reports.push(await auditProduct(browser, p.dir, p.label));
  } finally {
    await browser.close();
  }

  const failures = [];
  for (const r of reports) {
    if (!r.ok) failures.push(`${r.label}: ${[
      r.csp.scriptUnsafeInline && 'script-src unsafe-inline',
      r.csp.styleUnsafeInline && 'style-src unsafe-inline',
      r.csp.inlineStyleAttr && '静态内联 style 属性',
      r.cspConsole.length && `CSP console ${r.cspConsole.length}`,
      r.violations.length && `CSP violation ${r.violations.length}`,
      r.pageErrors.length && `pageerror ${r.pageErrors.length}`,
    ].filter(Boolean).join('; ')}`);
  }

  const report = { measuredAt: new Date().toISOString(), products: reports, ok: failures.length === 0, failures };
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.writeFileSync(path.join(REPORT_DIR, 'csp-audit-round4.json'), JSON.stringify(report, null, 2));

  for (const r of reports) {
    console.log(`=== ${r.label} === CSP unsafe-inline: script=${r.csp.scriptUnsafeInline} style=${r.csp.styleUnsafeInline}; CSP console=${r.cspConsole.length}; violations=${r.violations.length}; pageerror=${r.pageErrors.length}; nav=${r.nav.join(',')}`);
  }
  if (failures.length) { console.error('❌ CSP 复核未通过：' + failures.join(' | ')); process.exit(1); }
  console.log('✅ 分块与单文件产物均在严格 CSP 下无违规、无页面错误');
}

main().catch(e => { console.error(e); process.exit(1); });
