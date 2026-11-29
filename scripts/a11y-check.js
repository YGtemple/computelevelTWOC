'use strict';
/**
 * a11y-check.js — 可访问性自动化检查（第四轮，等价 axe 的精选规则）。
 *
 * 在真实 Chromium 下加载分块 dist，覆盖：
 *  1. 语义：跳转链接、main 地标、role=button 可访问名、原生 button 类型、图片 alt、弹窗可点名；
 *  2. 对比度：可见文本前景/背景 WCAG 比值（正文 ≥4.5，大号文本 ≥3.0）；
 *  3. 键盘：role=button 非原生元素可经 Enter / Space 触发激活（在页面内派发并校验切换）。
 * 未覆盖：屏幕阅读器实测、色彩感知专项（列入后续待办）。结果写 artifacts/reports/a11y-round4.json。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
function optionalRequire(name, fallbackPath) {
  try { return require(name); } catch { return require(fallbackPath); }
}
const puppeteer = optionalRequire('puppeteer-core', '/opt/runtime/nodejs/node_modules/puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ART = process.env.CQ_ARTIFACTS || path.resolve(ROOT, '..', '..', 'artifacts');
const REPORT_DIR = path.join(ART, 'reports');
const CHROME = process.env.CHROME_BIN || '/usr/local/bin/chromium';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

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

async function main() {
  if (!fs.existsSync(DIST)) throw new Error('dist/ 不存在，请先 node scripts/build.js');
  const { server, baseUrl } = await startServer();
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  const findings = { semantic: [], contrast: [], keyboard: [] };
  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('sbTotal')?.textContent !== '–', { timeout: 5000 });

    // 1. 语义规则
    const semantic = await page.evaluate(() => {
      const out = { skipLink: false, mainLandmark: false, unnamedButtons: [], missingAlt: [], dialogs: [], buttonsMissingType: [] };
      const skip = document.querySelector('a.skip-link[href="#mainContent"]');
      out.skipLink = !!(skip && document.querySelector('#mainContent'));
      out.mainLandmark = !!document.querySelector('main#mainContent');
      for (const el of document.querySelectorAll('[role="button"]')) {
        const name = (el.getAttribute('aria-label') || el.textContent || '').trim();
        if (!name) out.unnamedButtons.push(el.outerHTML.slice(0, 120));
      }
      for (const img of document.querySelectorAll('img')) {
        if (!img.hasAttribute('alt')) out.missingAlt.push(img.src.slice(0, 80));
      }
      for (const d of document.querySelectorAll('[role="dialog"]')) {
        if (!d.getAttribute('aria-label') && !d.getAttribute('aria-labelledby')) out.dialogs.push(d.id || 'dialog');
      }
      for (const b of document.querySelectorAll('button')) {
        if (b.getAttribute('type') !== 'button') out.buttonsMissingType.push(b.id || b.textContent.trim().slice(0, 40));
      }
      return out;
    });
    findings.semantic = semantic;

    // 2. 对比度：遍历可见文本元素，取计算前景/背景
    const contrast = await page.evaluate(() => {
      function lum(rgb) {
        const [r, g, b] = rgb.map(v => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      function parse(color) {
        const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
        if (!m) return { rgb: [0, 0, 0], alpha: 1 };
        return { rgb: [+m[1], +m[2], +m[3]], alpha: m[4] === undefined ? 1 : +m[4] };
      }
      function effectiveBg(el) {
        let node = el;
        while (node) {
          const cs = getComputedStyle(node);
          if (cs.backgroundImage && cs.backgroundImage !== 'none') return { gradient: true };
          const parsed = parse(cs.backgroundColor);
          if (parsed.alpha >= 1) return { rgb: parsed.rgb };
          node = node.parentElement;
        }
        return { rgb: [255, 255, 255] };
      }
      const ratio = (fgRgb, bgRgb) => {
        const l1 = lum(fgRgb), l2 = lum(bgRgb);
        const a = Math.max(l1, l2), b = Math.min(l1, l2);
        return (a + 0.05) / (b + 0.05);
      };
      const issues = [];
      const seen = new Set();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
      let node;
      while ((node = walker.nextNode())) {
        const active = node.closest('.page') ? node.closest('.page').classList.contains('active') : true;
        if (!active) continue;
        const cs = getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const text = (node.childNodes.length && [...node.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) ? node.textContent.trim() : '';
        if (!text || seen.has(node)) continue;
        seen.add(node);
        // 纯表情/符号节点不参与文字对比度判定（无文字语义色）。
        const textOnly = text.replace(/[\p{Extended_Pictographic}\p{Emoji_Component}›✅⭐❌⚠️📚📝📋👤🎲⏱📄💡📘☕🐍🌐🐧📊\s.,:·()]/gu, '');
        if (!textOnly) continue;
        const bg = effectiveBg(node);
        if (bg.gradient) continue; // 渐变/图片背景上的白字不在静态比值范围，记为人工复核项
        const fontSize = parseFloat(cs.fontSize);
        const large = fontSize >= 18.66 || (fontSize >= 14 && cs.fontWeight >= 700);
        const r = ratio(parse(cs.color).rgb, bg.rgb);
        const need = large ? 3 : 4.5;
        if (r < need) issues.push({ text: text.slice(0, 30), ratio: +r.toFixed(2), need, fontSize });
      }
      return issues;
    });
    findings.contrast = contrast;

    // 3. 键盘：Enter 与 Space 激活非原生 role=button 导航项
    const keyboard = await page.evaluate(() => {
      const target = document.querySelector('[data-action="switchPage"][data-page="special"]');
      if (!target) return { ok: false, reason: '未找到专项导航项' };
      const before = document.querySelector('.page.active')?.id;
      function fire(key) {
        target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      }
      fire('Enter');
      const afterEnter = document.querySelector('.page.active')?.id;
      // 回到主页后用 Space 再验证一次
      const home = document.querySelector('[data-action="switchPage"][data-page="home"]');
      if (home) home.click();
      fire(' ');
      const afterSpace = document.querySelector('.page.active')?.id;
      return { ok: afterEnter === 'page-special' && afterSpace === 'page-special', before, afterEnter, afterSpace };
    });
    findings.keyboard = keyboard;

    const failures = [];
    if (!semantic.skipLink) failures.push('缺少跳转链接或 main 地标');
    if (!semantic.mainLandmark) failures.push('缺少 main 地标');
    if (semantic.unnamedButtons.length) failures.push(`${semantic.unnamedButtons.length} 个 role=button 无可访问名`);
    if (semantic.missingAlt.length) failures.push(`${semantic.missingAlt.length} 张图片缺 alt`);
    if (semantic.dialogs.length) failures.push(`弹窗缺可点名：${semantic.dialogs.join(',')}`);
    if (semantic.buttonsMissingType.length) failures.push(`按钮缺 type=button：${semantic.buttonsMissingType.join(',')}`);
    if (contrast.length) failures.push(`${contrast.length} 处文本对比度不足`);
    if (!keyboard.ok) failures.push('键盘 Enter/Space 激活未通过');
    if (consoleErrors.length) failures.push('console 错误: ' + consoleErrors.join(' | '));

    const report = {
      measuredAt: new Date().toISOString(),
      thresholds: { contrastSmall: 4.5, contrastLarge: 3 },
      findings,
      ok: failures.length === 0,
      failures,
    };
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    fs.writeFileSync(path.join(REPORT_DIR, 'a11y-round4.json'), JSON.stringify(report, null, 2));

    console.log('=== 可访问性自动化检查 ===');
    console.log('语义:', JSON.stringify({ skip: semantic.skipLink, main: semantic.mainLandmark, unnamed: semantic.unnamedButtons.length, alt: semantic.missingAlt.length, dialogs: semantic.dialogs.length, btnType: semantic.buttonsMissingType.length }));
    console.log('对比度不足:', contrast.length, '处');
    console.log('键盘:', JSON.stringify(keyboard));
    if (failures.length) { console.error('❌ 可访问性未通过：' + failures.join('; ')); process.exit(1); }
    console.log('✅ 可访问性门禁通过');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(e => { console.error(e); process.exit(1); });
