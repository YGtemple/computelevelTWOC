/**
 * build.js — 把 src/ 组装为可部署的 dist/ 静态产物。
 *
 * 用法：
 *   node scripts/build.js            # 分块产物（data/*.json 按需 fetch，适配 Pages / Capacitor）
 *   node scripts/build.js --single    # 单文件离线包：内联 CSS/JS/JSON 到 dist/index.html
 *
 * 产物：
 *   dist/index.html
 *   dist/css/*.css  dist/js/*.js  dist/data/**.json  dist/manifest.webmanifest  dist/sw.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const DIST_SINGLE = path.join(ROOT, 'dist-single');
const SINGLE = process.argv.includes('--single');

// 仅溯源保留、不参与运行时打包的原始数据文件（内嵌副本原件，映射见 paper-copy-round4.json）。
const DATA_EXCLUDE = new Set(['papers.json']);

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    // 原始套卷内嵌副本 JSON 仅作溯源保留在 src/data，不进入运行时产物；
    // 运行时使用 papers.normalized.json 共享 ID 引用 + paper-only 旁路注册表。
    if (DATA_EXCLUDE.has(entry.name)) continue;
    if (entry.isDirectory()) copyDir(src, dst);
    else fs.copyFileSync(src, dst);
  }
}

function read(p) { return fs.readFileSync(p, 'utf8'); }
// HTML 解析器对 <script>/<style> 原始文本中的 CRLF 做归一化（\r 被剥离），
// 内联内容与 CSP 哈希都必须按归一化后的 LF 文本计算，否则浏览器重算哈希不匹配。
function normalizeEol(s) { return s.replace(/\r\n/g, '\n').replace(/\r/g, '\n'); }
function write(p, content) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content); }

function manifest() {
  return {
    name: '计算机等级考试刷题题库',
    short_name: '等级考刷题',
    description: '计算机等级考试选择题、大题与知识点刷题应用，进度保存在本地。',
    start_url: './index.html',
    display: 'standalone',
    background_color: '#f5f7fa',
    theme_color: '#4a90d9',
    lang: 'zh-CN',
    icons: [
      { src: './icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: './icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: './icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}

function listStatic(dirName) {
  const out = [];
  function walk(dir, rel) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const relPath = rel ? rel + '/' + entry.name : entry.name;
      if (entry.isDirectory()) walk(full, relPath);
      else if (entry.name.endsWith('.css') || entry.name.endsWith('.js')) out.push(`./${dirName}/${relPath}`);
    }
  }
  walk(path.join(SRC, dirName), '');
  return out;
}

/** 对本次实际产物做确定性内容指纹；任何源码或数据变化都生成新的离线缓存命名空间。 */
function outputFingerprint(dir) {
  const hash = crypto.createHash('sha256');
  function walk(current, rel) {
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const relPath = rel ? rel + '/' + entry.name : entry.name;
      if (entry.isDirectory()) walk(full, relPath);
      else { hash.update(relPath); hash.update(fs.readFileSync(full)); }
    }
  }
  walk(dir, '');
  return hash.digest('hex').slice(0, 12);
}

function collectData() {
  const dataDir = path.join(SRC, 'data');
  const bag = {};
  function walk(dir, rel) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const key = rel ? rel + '/' + entry.name : entry.name;
      if (entry.isDirectory()) walk(full, key);
      else if (entry.name.endsWith('.json') && !DATA_EXCLUDE.has(entry.name)) bag[key.replace(/\.json$/, '')] = JSON.parse(read(full));
    }
  }
  walk(dataDir, '');
  return bag;
}

function buildSingleFile(html) {
  const data = collectData();
  let dataInjected = false;
  const inline = (tag, file) => {
    const rel = file.replace(/^\.\//, '');
    const content = normalizeEol(read(path.join(SRC, rel)));
    if (tag === 'style') return `<style>\n${content}\n</style>`;
    if (!dataInjected) {
      dataInjected = true;
      return `<script>window.CQ_DATA = window.CQ_DATA || ${JSON.stringify(data)};\n${content}\n</script>`;
    }
    return `<script>\n${content}\n</script>`;
  };
  let out = html;
  out = out.replace(/<link rel="stylesheet" href="css\/([^"]+)">/g, (m, f) => inline('style', 'css/' + f));
  out = out.replace(/<script src="js\/([^"]+)"><\/script>/g, (m, f) => inline('script', 'js/' + f));
  // 单文件不再需要外链 manifest / sw
  out = out.replace(/<link rel="manifest"[^>]*>/, '');
  return applyInlineCspHashes(out);
}

/** 为单文件内联的 <script>/<style> 计算 CSP sha256 哈希源，避免在严格 CSP 下放开 unsafe-inline。 */
function cspInlineHashes(html, tag) {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g');
  const set = new Set();
  let m;
  while ((m = re.exec(html))) {
    const h = crypto.createHash('sha256').update(normalizeEol(m[1]), 'utf8').digest('base64');
    set.add(`'sha256-${h}'`);
  }
  return [...set];
}

function applyInlineCspHashes(html) {
  // 严格 CSP：script-src / style-src 均无 unsafe-inline；内联 <script>/<style>
  // 块按内容逐块计算 sha256 哈希源注入。分块产物脚本/样式全部外链，无需哈希。
  const scriptHashes = cspInlineHashes(html, 'script');
  const styleHashes = cspInlineHashes(html, 'style');
  let out = html;
  if (scriptHashes.length) {
    out = out.replace(/(script-src\s+'self')/, `$1 ${scriptHashes.join(' ')}`);
  }
  if (styleHashes.length) {
    out = out.replace(/(style-src\s+'self')/, `$1 ${styleHashes.join(' ')}`);
  }
  return out;
}

function main() {
  const outDir = SINGLE ? DIST_SINGLE : DIST;
  fs.rmSync(outDir, { recursive: true, force: true });
  copyDir(SRC, outDir);
  write(path.join(outDir, 'manifest.webmanifest'), JSON.stringify(manifest(), null, 2));

  // 离线缓存脚本（分块产物模式生效；单文件模式下 sw.js 不注册）
  const rawVersion = require(path.join(SRC, 'js', 'constants.js')).APP_VERSION || '4.1.0';
  const version = String(rawVersion).replace(/^v/, '');
  const cacheName = `computelevel-v${version}-${outputFingerprint(outDir)}`;
  const precache = [
    './', './index.html', './manifest.webmanifest',
    './icon.svg', './icon-192.png', './icon-512.png',
    ...listStatic('css'), ...listStatic('js'),
  ];
  if (!SINGLE) {
    write(path.join(outDir, 'sw.js'), `
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE = ${JSON.stringify(precache)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k.startsWith('computelevel-') && k !== CACHE_NAME).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((resp) => {
      const copy = resp.clone();
      caches.open(CACHE_NAME).then((c) => c.put(e.request, copy));
      return resp;
    }).catch(() => hit))
  );
});
`);
  }

  if (SINGLE) {
    const html = read(path.join(outDir, 'index.html'));
    write(path.join(outDir, 'index.html'), buildSingleFile(html));
    // 单文件模式移除分块数据与独立 css/js（保留目录但不打包进 HTML）
    fs.rmSync(path.join(outDir, 'data'), { recursive: true, force: true });
    fs.rmSync(path.join(outDir, 'css'), { recursive: true, force: true });
    fs.rmSync(path.join(outDir, 'js'), { recursive: true, force: true });
    fs.rmSync(path.join(outDir, 'sw.js'), { force: true });
  }

  const stats = fs.statSync(path.join(outDir, 'index.html'));
  console.log(`构建完成（${SINGLE ? '单文件' : '分块'}）：${path.relative(ROOT, outDir)}/index.html ${stats.size} 字节`);
}

main();
