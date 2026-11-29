'use strict';
/**
 * single-smoke.js — 单文件离线包（dist-single）严格 CSP 冒烟。
 *
 * 1. 静态核对：逐个提取内联 <script>/<style> 块，重算 sha256，
 *    与写入 CSP meta 的 'sha256-...' 清单逐一匹配（哈希不一致会被浏览器拦截）。
 * 2. 真实 Chromium 加载 dist-single：断言首屏题量填充、注册表就绪、
 *    无 pageerror、无 console error（含 CSP 拦截报告）。
 *
 * 前置：先运行 `node scripts/build.js --single`。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');

function optionalRequire(name, fallbackPath) {
  try { return require(name); } catch { return require(fallbackPath); }
}
const puppeteer = optionalRequire('puppeteer-core', '/opt/runtime/nodejs/node_modules/puppeteer-core');

const ROOT = path.resolve(__dirname, '..', '..');
const SINGLE = path.join(ROOT, 'dist-single');
const CHROME = process.env.CHROME_BIN || '/usr/local/bin/chromium';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

function cspHashes(html, tag) {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g');
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    // 与浏览器一致：按归一化 LF 文本计算哈希（HTML 解析器剥离 \r）。
    const body = m[1].replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    out.push('sha256-' + crypto.createHash('sha256').update(body, 'utf8').digest('base64'));
  }
  return out;
}

function verifyHashes(html) {
  const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  const failures = [];
  // 严格 CSP：脚本块与样式块均需哈希匹配（无 unsafe-inline）。
  for (const tag of ['script', 'style']) {
    const actual = cspHashes(html, tag);
    const directive = (csp.match(new RegExp(`${tag}-src[^;]*`)) || [''])[0];
    for (const h of actual) {
      if (!directive.includes(`'${h}'`)) failures.push(`${tag} 块哈希未写入 CSP：${h.slice(0, 24)}…`);
    }
    const listed = directive.match(/'sha256-[^']+'/g) || [];
    for (const l of listed) {
      if (!actual.includes(l.slice(1, -1))) failures.push(`CSP 中 ${l} 无对应内联块`);
    }
  }
  return failures;
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const file = path.join(SINGLE, rel);
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}/` }));
  });
}

async function main() {
  const indexPath = path.join(SINGLE, 'index.html');
  if (!fs.existsSync(indexPath)) throw new Error('dist-single/index.html 不存在，请先 npm run build:single');
  const html = fs.readFileSync(indexPath, 'utf8');

  const hashFailures = verifyHashes(html);
  if (hashFailures.length) {
    for (const f of hashFailures) console.error('❌ ' + f);
    process.exit(1);
  }
  console.log('✅ 内联脚本/样式哈希与 CSP 清单逐一匹配');

  const { server, baseUrl } = await startServer();
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: true, dumpio: false,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  const page = await browser.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('dialog', (d) => d.dismiss());

  let bootOk = false;
  let total = '';
  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('sbTotal')?.textContent !== '–', { timeout: 5000 });
    total = await page.$eval('#sbTotal', el => el.textContent);
    const bankReady = await page.evaluate(() => !!window.CQ_BANK && Array.isArray(window.CQ_BANK.allChoice()));
    bootOk = total === '7442' && bankReady;
  } finally {
    await browser.close();
    server.close();
  }

  if (!bootOk) { console.error(`❌ 单文件包首屏未就绪：题量=${total}`); process.exit(1); }
  if (pageErrors.length) { console.error('❌ 单文件包页面错误：' + pageErrors.join(' | ')); process.exit(1); }
  if (consoleErrors.length) { console.error('❌ 单文件包 console 错误：' + consoleErrors.join(' | ')); process.exit(1); }
  console.log(`✅ 单文件包在严格 CSP 下启动成功：题量 ${total}，无页面/console 错误`);
}

main().catch((e) => { console.error(e); process.exit(1); });
