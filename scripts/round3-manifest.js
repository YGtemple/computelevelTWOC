'use strict';
/** 第三轮产物元数据与哈希汇总（只读，输出到 artifacts/reports/apk-metadata.round3.json）。 */
const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');

const AGENT = path.resolve(__dirname, '..', '..', '..');
const ROOT = path.join(AGENT, 'workspace/computelevelTWOC');
const ART = path.join(AGENT, 'artifacts');

function sha(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
function size(p) { return fs.statSync(p).size; }
function dirTotal(dir) {
  let t = 0, n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { const r = dirTotal(f); t += r.bytes; n += r.files; }
    else { t += fs.statSync(f).size; n++; }
  }
  return { bytes: t, files: n };
}

const apk = path.join(ART, 'apk/computelevelTWOC-debug-round3.apk');
const distIdx = path.join(ROOT, 'dist/index.html');
const singleIdx = path.join(ROOT, 'dist-single/index.html');
const distManifest = path.join(ROOT, 'dist/manifest.webmanifest');
const integrity = JSON.parse(fs.readFileSync(path.join(ART, 'reports/integrity-round3.json'), 'utf8'));
const perf = JSON.parse(fs.readFileSync(path.join(ART, 'reports/perf-web.json'), 'utf8'));

const meta = {
  generatedAt: new Date().toISOString(),
  round: 3,
  artifact: 'debug APK（非 release；本轮不生成 AAB/发布签名）',
  apk: {
    path: path.relative(AGENT, apk),
    bytes: size(apk),
    sha256: sha(apk),
    package: 'com.ygtemple.computeleveltwoc',
    versionCode: 3,
    versionName: '4.2.0',
    label: '等级考刷题',
    minSdkVersion: 24,
    targetSdkVersion: 36,
    compileSdkVersion: 36,
    allowBackup: false,
    networkSecurityConfig: '@xml/network_security_config（全局禁止明文，未配置放行域名）',
    signer: 'Android Debug（本地调试签名，非发布签名）',
    signerCertSha256: 'b3d97ce69e0593e11e5a93730b7ba158cbb49e72241d309ab2610daa249fee11',
    verifiedBy: 'apksigner verify --print-certs；aapt2 dump badging / xmltree'
  },
  web: {
    dist: { indexHtmlBytes: size(distIdx), sha256: sha(distIdx), ...dirTotal(path.join(ROOT, 'dist')) },
    distSingle: { indexHtmlBytes: size(singleIdx), sha256: sha(singleIdx), ...dirTotal(path.join(ROOT, 'dist-single')) },
    manifestWebmanifest: { sha256: sha(distManifest) }
  },
  data: integrity.counts,
  perfBudget: perf.budgetStatus,
  gates: {
    lint: '28 JS 语法 / 危险动态执行 / 硬编码题量 / 静态内联样式属性检查通过',
    regression: 'node:test 28/28 通过（单元 + jsdom 集成）',
    e2e: 'Chromium 分块产物 22/22 通过',
    singleSmoke: '单文件 CSP 脚本哈希匹配 + 首屏启动无 pageerror/console error',
    perf: '6 项预算全部通过'
  }
};

fs.writeFileSync(path.join(ART, 'reports/apk-metadata.round3.json'), JSON.stringify(meta, null, 2));
console.log(JSON.stringify(meta.web, null, 2));
console.log('apk bytes', meta.apk.bytes, 'sha256', meta.apk.sha256.slice(0, 16));
