# 原生桥接说明（Capacitor Android 壳）

## 1. 现状

Web 包与原生壳之间通过 Capacitor 运行时暴露的 `window.Capacitor` 桥接；桥接代码全部带存在性守卫，Web/PWA 环境下自动回退到浏览器方案，不依赖原生插件也能运行。

| 能力 | Web / PWA 路径 | 原生壳路径 | 代码位置 |
| --- | --- | --- | --- |
| 进度导出 | Blob + `<a download>` 落浏览器下载目录 | `@capacitor/filesystem` 写入文档目录，再经 `@capacitor/share` 面板分享 | `src/js/ui/feedback.js` `exportData` |
| 进度导入 | `<input type="file" id="importFile">` + `FileReader` 本地读取合并 | 同一文件输入框；WebView 由系统文件选择器承接 | `src/js/ui/feedback.js` `importData` |
| 反馈文案 | 剪贴板复制，失败回退提示手动复制 | 同上，无原生上报通道 | `src/js/ui/feedback.js` `copyFeedback` |

## 2. 插件清单（`capacitor-app/package.json`）

- `@capacitor/filesystem`：写入备份 JSON（目录 `Documents`，`recursive: true`）；返回 URI 供分享。
- `@capacitor/share`：接收文件 URI 弹出系统分享面板；用户取消不视为错误。
- 桥接判定：`cap.isNativePlatform()` 为真且 `cap.Plugins.Filesystem` 存在才走原生路径；任一不满足回退 Web 下载。

## 3. 构建与同步

```bash
# Web 离线包并同步到壳 www（index.html / 图标 / manifest）
npm run build:single
node scripts/android-sync.js

# 壳依赖与插件注册
cd capacitor-app
npm ci
npx cap copy android

# 构建 debug APK
cd android
./gradlew assembleDebug
```

产物：`capacitor-app/android/app/build/outputs/apk/debug/app-debug.apk`。

### 3.1 可复现性口径（内容成员级，非整包字节）

- 比对方式：解压两次构建的 APK，逐成员比较名称集合与解压内容 sha256；签名块（APK v2/v3，无 v1 `META-INF/*.RSA/.SF/.MF` 条目）不纳入内容成员比对。
- 实测（第五轮，`scripts/apk-repro.js` → `artifacts/reports/apk-repro-round5.json`）：两份 debug 包各 454 个成员，成员名集合一致，非签名内容成员解压哈希全部一致（0 处内容不一致）。
- **不宣称整包字节一致**：两次构建整包 sha256 与体积不同，差异来自 ZIP 对齐填充、打包顺序与签名块等 debug 非确定元数据；本轮未做固定时间戳、固定对齐或确定性签名的可复现构建。

## 4. 已核验与未验证边界

- 已在构建产物内核验：插件类进入 dex、`allowBackup=false` 进入合并清单、web 资产与图标入包、debug 证书签名校验通过。
- **未真机/模拟器验证**：本环境无 system-images、无 adb 设备；Filesystem 实际写入目录、Share 面板弹出、文件选择器在 WebView 内的系统承接均未实机确认。
- 导入文件选择器在无头 Chromium E2E 中通过持久化 `#importFile` 输入框 `uploadFile` 驱动；WebView 内的系统选择行为待设备验证。
- 本轮不生成 release/AAB，不创建发布 keystore；无混淆、无渠道包配置。
- 应用不发起远程请求；`networkSecurityConfig` 全局禁止明文流量，未配置任何放行域名。

## 5. 后续接入原生能力时

- 新插件先在 `capacitor-app/package.json` 声明版本，`npx cap sync` 注册；
- Web 调用前必须做 `cap.Plugins.X` 存在性守卫，并保留 Web 回退；
- 涉及权限的能力须在 `AndroidManifest.xml` 显式声明并在文档登记；
- 真机验证结果回填本文件，不得把“代码已接线”表述为“真机已验证”。
