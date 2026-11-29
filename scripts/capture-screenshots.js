'use strict';
/**
 * capture-screenshots.js — 用无头 Chromium 截取首页桌面与 390px 窄屏截图，写入 docs/screenshots/。
 * 前置：先 npm run build 生成 dist/。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

function optionalRequire(name, fallbackPath) {
  try { return require(name); } catch { return require(fallbackPath); }
}
const puppeteer = optionalRequire('puppeteer-core', '/opt/runtime/nodejs/node_modules/puppeteer-core');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'docs', 'screenshots');
const CHROME = process.env.CHROME_BIN || '/usr/local/bin/chromium';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rel = req.url.split('?')[0].replace(/^\/+/, '');
      let file = path.join(DIST, rel || 'index.html');
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}/` }));
  });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const { server, baseUrl } = await startServer();
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage();
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('sbTotal')?.textContent !== '–', { timeout: 5000 });
    await page.waitForFunction(() => window.CQ_BANK && window.CQ_BANK.allChoice().length === 7442 && window.CQ_BANK.registry.big.length === 749, { timeout: 8000 });

    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
    await page.screenshot({ path: path.join(OUT, 'home-desktop.png'), fullPage: false });

    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
    await sleep(150);
    await page.screenshot({ path: path.join(OUT, 'home-narrow.png'), fullPage: false });

    console.log('截图已写入 docs/screenshots/');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
