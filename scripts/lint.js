/**
 * lint.js — 轻量静态门禁（零依赖，替代完整 linter）。
 *
 * 检查项：
 *  1. 全部 src/js 与 scripts JS 通过 `node --check` 语法解析；
 *  2. 禁止危险动态执行：eval( / new Function( / document.write(；
 *  3. 源码 JS 不得硬编码基线题量（题量必须来自注册表/manifest）；
 *  4. index.html 必须包含 CSP、核验状态占位、反馈弹窗；
 *  5. manifest 引用的位图图标文件必须存在。
 *
 * 用法：node scripts/lint.js   （失败退出码 1）
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const failures = [];
const passes = [];

function walkJs(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkJs(full));
    else if (e.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function checkSyntax(file) {
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (r.status !== 0) {
    failures.push(`语法检查失败 ${path.relative(ROOT, file)}：\n${r.stderr || r.stdout}`);
  } else {
    passes.push(`语法 OK ${path.relative(ROOT, file)}`);
  }
}

const FORBIDDEN = [
  { re: /\beval\s*\(/, label: 'eval()' },
  { re: /new\s+Function\s*\(/, label: 'new Function()' },
  { re: /document\.write\s*\(/, label: 'document.write()' },
  // 严格 style-src 下禁止任何 CSSOM 内联样式写入；可见性/颜色/进度宽度一律走受控类。
  { re: /\.style\s*[\.\[]/, label: 'CSSOM 内联样式写入（须改为受控 CSS 类）' },
  { re: /setAttribute\(\s*['"]style['"]/, label: 'setAttribute("style") 内联样式（须改为受控 CSS 类）' },
];

// 基线实测题量，禁止在运行时代码里写死（测试/报告除外）
const HARDCODED_COUNTS = ['7442', '750', '749', '721', '722', '596'];

function scanSource(file) {
  const rel = path.relative(ROOT, file);
  if (rel === path.join('scripts', 'lint.js')) return; // 门禁自身保留模式字面量
  const text = fs.readFileSync(file, 'utf8');
  for (const f of FORBIDDEN) {
    if (f.re.test(text)) failures.push(`禁止使用 ${f.label}：${rel}`);
  }
  if (rel.startsWith('src' + path.sep)) {
    for (const n of HARDCODED_COUNTS) {
      if (text.includes(n)) failures.push(`源码硬编码题量 ${n}（题量必须来自注册表/manifest）：${rel}`);
    }
    if (/style="[^"]*"/.test(text)) failures.push(`JS 模板出现内联 style 属性（须改为 CSS 类或 CSSOM）：${rel}`);
  }
}

function checkHtml() {
  const html = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
  if (!/Content-Security-Policy/i.test(html)) failures.push('index.html 缺少 CSP meta');
  const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  if (/script-src[^;]*'unsafe-inline'/.test(csp)) failures.push('CSP script-src 不得保留 unsafe-inline（脚本须外链）');
  if (/style-src[^;]*'unsafe-inline'/.test(csp)) failures.push('CSP style-src 不得保留 unsafe-inline（动态样式须走受控 CSS 类）');
  if (/style="[^"]*"/.test(html)) failures.push('index.html 不得保留静态内联 style 属性（须改为 CSS 类）');
  if (!html.includes('id="sourceNote"')) failures.push('index.html 缺少核验状态占位 #sourceNote');
  if (!html.includes('id="feedbackModal"')) failures.push('index.html 缺少反馈弹窗 #feedbackModal');
  if (!html.includes('id="importFile"')) failures.push('index.html 缺少导入文件输入框 #importFile');
  if (!html.includes('icon-192.png')) failures.push('index.html 未引用 192 PNG 图标');
  for (const icon of ['icon.svg', 'icon-192.png', 'icon-512.png']) {
    if (!fs.existsSync(path.join(ROOT, 'src', icon))) failures.push(`缺少图标文件 src/${icon}`);
  }
  // 脚本引用文件必须真实存在（含 js/ui/ 子模块）
  for (const m of html.matchAll(/<script src="js\/([^"]+)"><\/script>/g)) {
    const rel = path.join('src', 'js', m[1]);
    if (!fs.existsSync(path.join(ROOT, rel))) failures.push(`index.html 引用的脚本不存在：${rel}`);
  }
}

function main() {
  const jsFiles = [...walkJs(path.join(ROOT, 'src', 'js')), ...walkJs(path.join(ROOT, 'scripts'))];
  for (const f of jsFiles) { checkSyntax(f); scanSource(f); }
  checkHtml();

  if (failures.length) {
    console.error('❌ 静态门禁未通过：');
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
  }
  console.log(`✅ 静态门禁通过：${jsFiles.length} 个 JS 文件，${passes.length} 项语法检查，无危险动态执行，无硬编码题量。`);
}

main();
