/**
 * android-sync.js — 把离线单文件产物同步到 Capacitor 的 www 目录。
 *
 * 前置：先运行 `node scripts/build.js --single` 生成 dist-single/。
 * 本脚本只复制 Web 资产（index.html、图标、manifest）；原生壳依赖安装与
 * `npx cap copy android` 由调用方（package.json 的 android 脚本 / CI）完成。
 * 不在此脚本里改动 AndroidManifest、签名配置或用户数据。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SINGLE = path.join(ROOT, 'dist-single');
const WWW = path.join(ROOT, 'capacitor-app', 'www');

const ASSETS = ['index.html', 'icon.svg', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];

function main() {
  if (!fs.existsSync(path.join(SINGLE, 'index.html'))) {
    console.error('未找到 dist-single/index.html，请先运行 `npm run build:single`。');
    process.exit(1);
  }
  fs.rmSync(WWW, { recursive: true, force: true });
  fs.mkdirSync(WWW, { recursive: true });
  for (const name of ASSETS) {
    const src = path.join(SINGLE, name);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(WWW, name));
  }
  console.log(`已同步 ${ASSETS.length} 项 Web 资产到 capacitor-app/www/`);
}

main();
