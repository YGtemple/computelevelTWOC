# 更新记录

## 第五轮（v4.2.0 续）：门禁失败关闭负例、长列表多次采样、fuzz/分区门禁、仅自评剥离、APK 内容级可复现口径

### 门禁 / 失败关闭
- 完整性门禁 `integrity-measure-r4.js` 在 `ok=false` 时 `process.exit(1)`；重复签名组、大题缺答案/缺解析等可容忍台账不计入失败。
- 新增 `scripts/negative-probe.js`（`npm run test:negative`）：构造重复 id / 空题干 / 非法选项 / 非法答案 / 答案越界 / 大题空题干临时夹具，经真实门禁断言 exit 1 并报出各类异常；真实源数据断言 exit 0；静态扫描各门禁脚本均含失败关闭路径。CI `test` 作业追加该负例探针步骤。

### 长列表 / 采样门禁
- 各视图分页规模下调（大题 20、套卷 12、收藏错题 20、专项 18、知识点 15），缩小单页 DOM 节点与任务量。
- `tests/e2e/list-baseline.js` 改为每视图连续 5 次访问采样，输出 min/median/max（节点/条目/堆/长任务），保守阈值：节点 1200、堆 60MB、条目 24、长任务 180ms，留足余量。

### 测试 / fuzz / 告警
- 新增 `tests/fuzz.test.js`（固定种子可复现）：转义随机串 300 次、快照导入冲突 20 轮随机合并、套卷旁路解析 100 次随机引用、结构校验随机非法样本、大题分区互斥穷尽。
- 新增 `tests/isolation.test.js`：真实数据下有答案/仅自评两区互斥穷尽（28 / 721 / 749），并静态守护模考大题池只取有答案池、大题列表默认有答案分区。
- jsdom 装配助手打桩 `window.prompt` 与 `navigator.clipboard`，消除未实现接口的非致命告警。

### 内容可信度 / 仅自评剥离
- 模考大题池由全量大题改为只取 `bigWithAnswer()`；仅自评大题归入独立资料库，不进入默认练习与模考组卷，不自动判分；本轮未补造任何答案/解析。
- 首页来源说明改为三层可信度披露：未逐题核定（选择题 + 有答案大题）、有参考答案（28）、仅自评独立资料库（721）。

### APK 可复现口径
- 新增 `scripts/apk-repro.js`：解压两份 APK 逐成员比较名称集合与解压内容 sha256，输出 `apk-repro-round5.json`。
- 口径改为「内容成员可复现、整包 debug 元数据非确定」：两次构建 454 个成员名称一致、内容哈希 0 不一致；整包 sha256/体积因对齐/打包顺序/签名块非确定，不宣称字节一致。未做固定时间戳/对齐/确定性签名的可复现构建。

### 遗留边界（本轮未闭环）
- 答案正确性仍未逐题核定；721 道大题仅自评；20 组重复签名台账保留。
- 仅 debug 签名；无设备/模拟器，未实机安装；本轮不生成 release/AAB，不创建发布 keystore。
- 远端 GitHub Actions 未触发，CI 仅本地同路径命令复核；未做屏幕阅读器实测与虚拟滚动。

## 第四轮（v4.2.0 续）：CSP 样式收口、覆盖率/包体积门禁、套卷引用规范化、长列表与 a11y 基线

### 安全 / CSP
- 动态 display / 侧边色条 / 进度宽度全部迁移到状态驱动的受控 CSS 类（`is-hidden` / `accent-0..5` / `pct-0..100` 分桶），不再经 CSSOM 写内联样式；`style-src` 去除 `unsafe-inline`。
- 单文件产物内联 `<style>` 块与 `<script>` 块一样按内容计算 `sha256` 哈希源注入 CSP；新增 `scripts/csp-audit.js` 在真实 Chromium 下分别加载分块与单文件产物，采集 console CSP 报错、`securitypolicyviolation` 事件与 pageerror，两类产物均 0 违规、0 页面错误。
- 静态门禁追加：禁止 `.style.` / `setAttribute('style')` CSSOM 内联写入；`style-src` 不得含 unsafe-inline。

### 测试 / 门禁
- 新增覆盖率门禁 `scripts/coverage-gate.js`：Node 内置测试覆盖率，核心模块（bank/escape/store）与汇总分别设线；补 `tests/exception.test.js` 覆盖损坏快照、写入配额、冲突合并累加、旁路对象回退、洗牌不可变、纯文本回退等异常分支。
- 新增外壳包体积门禁 `scripts/bundle-gate.js`：HTML/JS/CSS 外壳预算独立于题库数据体积，超限即退出 1。
- 长列表基线 `tests/e2e/list-baseline.js`：逐页采样 DOM 节点数、JS 堆用量、长任务条数与最长时长、单页条目数，分页规模下均在阈值内。
- 可访问性自动化 `scripts/a11y-check.js`：语义地标/可访问名/按钮类型/图片 alt/弹窗点名、WCAG 对比度（正文 4.5 / 大字 3.0）、Enter/Space 键盘激活。

### 数据 / 套卷规范化
- 49 套卷的题目/大题由内嵌对象副本改为共享 ID 引用：`scripts/normalize-papers.js` 产出 `papers.normalized.json` 与旁路共享注册表 `paper-only-choice.json` / `paper-only-big.json`；原始 `src/data/papers.json` 保留未改，逐处「出现位置 → 解析 ID / 匹配方式 / 内容哈希」映射见 `paper-copy-round4.json`。
- 运行时产物不再打包原始内嵌副本 JSON（分块 `dist/data` 与单文件内联包均排除 `papers.json`），题库数据体积下降；未补造任何答案，721 道仅自评大题保持无答案状态。

### 遗留边界（本轮未闭环）
- 答案正确性仍未逐题核定；721 道大题仅自评；20 组重复签名台账保留。
- 仅 debug 签名；无设备/模拟器，未实机安装；本轮不生成 release/AAB，不创建发布 keystore。
- 长列表维持分页切片，未引入虚拟滚动（以 DOM/内存/长任务基线门禁兜底）；未做屏幕阅读器实测；远端 GitHub Actions 未触发，CI 仅本地同路径命令复核。

## v4.2.0 — 第三轮：内容分层、去重台账、视图拆分、工程门禁加固

### 内容分层与可信度（不伪造结论）
- 大题按可信度分两层：默认「有参考答案（28）」分区；721 道缺答案/解析大题进入独立「仅自评 · 暂无答案」分区，默认练习入口不再混入缺答案条目；两层互斥计数。
- 选择题提供默认去重视图（同题同选项同答案签名每组保留首条，7442 → 7422）；`duplicateGroups()` 保留 20 组重复签名原始台账，可切回原始视图，注册表不删题。
- 继续在首页披露、大题详情、文档中标注：选择题与缺答案大题答案均未逐题核定，不承诺正确率，不提供自动判分。

### 工程与架构
- `ui.js` 单体按真实视图边界拆为 `ui/` 九个模块（core/markdown/home/lists/search/detail/quiz/mine/mock/feedback），`ui.js` 仅做装配；依赖注入与跨模块经 api 调用。
- 生成 `package-lock.json`（Web 与 Capacitor 壳各一份），CI 与本地以 `npm ci` 洁净安装为准。
- 新增性能预算门禁 `scripts/perf-gate.js`：先实测再断言体积/解析/查询/校验全部在阈值内；`test:regression` 聚合单元 + 集成回归。
- E2E 补真实文件选择器导入（持久化 `#importFile` + uploadFile 端到端合并断言）；覆盖大题分层、去重台账；分块产物 22 项断言。
- 新增 `tests/e2e/single-smoke.js`：单文件离线包脚本哈希核对 + 真实浏览器启动冒烟（无 pageerror/console error）。
- 修复快照导入返回结构：`importSnapshot` 回写作答数/错题/收藏集合，导入提示不再读取缺失字段。
- 补齐 `scripts/android-sync.js`：把 `dist-single` Web 资产同步到壳 `www/`；`npm run android` 串联同步与 `cap copy`。
- CI 新增 Android job：构建 debug APK、`apksigner` 签名校验、`aapt2` badging 与 allowBackup 复核、上传 APK 产物。

### 安全
- CSP `script-src` 去除 `unsafe-inline`：分块产物脚本全部外链；单文件内联脚本块由构建脚本计算 `sha256` 哈希源注入 CSP，不依赖 unsafe-inline。
- 静态内联 `style` 属性全部移除，改为 CSS 工具类或 CSSOM（`data-accent`/`data-progress` 赋值）；`style-src` 暂保留 `unsafe-inline` 以兼容经 CSSOM 动态切换的 display/颜色/进度，严格 style-src 收口列入待办。
- Android 补 `networkSecurityConfig`：全局禁止明文流量，未配置放行域名；维持 `allowBackup=false`。
- 静态门禁补充：script-src 不得含 unsafe-inline、不得出现静态内联 style 属性、导入输入框存在性、index.html 引用脚本文件须真实存在。

### 文档
- 新增 `CONTRIBUTING.md`（环境/命令/结构约定/提交清单/数据可信度约束）。
- 新增 `docs/NATIVE-BRIDGE.md`（Filesystem/Share 桥接现状、回退路径、已核验与未真机验证边界）。
- 新增 `docs/A11Y-MOBILE-AUDIT.md`（可访问性与移动体验现状、问题清单与待办）。
- 补 `aria-pressed`：去重视图开关、大题分层切换按钮；`role="button"` 非原生元素支持 Enter/Space 键激活。

### 遗留边界
- 答案未逐题核定；721 道大题仅自评；20 组重复签名与套卷内嵌副本保留。
- 仅 debug 签名；无设备/模拟器，未实机安装；本轮不生成 release/AAB，不创建发布 keystore。
- 原生 Filesystem/Share 路径未真机验证；严格 style-src、颜色对比度抽检、屏幕阅读器实测与虚拟滚动待后续收口。

## v4.1.0 — 第二轮：可信度披露、分页、测试门禁与 PWA 加固

### 数据可信度
- 空题干大题（`big_418`）在注册层过滤并登记到 `registry.excluded`（含原因与原始条目），不再渲染空卡片；原始 JSON 不删。
- 无答案大题卡片标注「暂无参考答案」，详情明示「仅可对照自评、不自动判分、准确性未经逐题核定」；首页核验状态输出原始/可展示/排除/有答案/缺答案计数。
- 导入 `answered` 冲突合并：firstCorrect 取或、correct 取或、作答次数累加、时间取最近；错题/收藏去重并集。

### 体验与排版
- 大题/套卷/收藏错题/专项/知识点五个长列表改为分页切片 + 分页器，筛选与搜索切换回到第一页。
- 知识点 Markdown 管道表渲染为语义 `<table class="md-table">`。
- 新增问题反馈 / 题目更正弹窗：选择题与大题详情、「我的」菜单入口；本地生成反馈文案并复制，不联网上传。

### PWA 与安全
- 图标改为几何书本 SVG，补 192/512 PNG；Manifest 含两档位图。
- SW 版本化缓存：install 预缓存核心资产，activate 清理旧 `computelevel-*` 缓存；fetch 仅处理同源 GET。
- 增加 CSP meta（`default-src 'self'`、`base-uri 'none'`、`form-action 'none'`）。
- Android 壳 `allowBackup=false`。
- 修复单文件内联数据键名与 loader 查找不匹配的问题；补齐刷题底部 prev/next 按钮 id。

### 测试与工程
- 新增静态门禁 `scripts/lint.js`：语法解析、禁 eval/new Function/document.write、源码不硬编码题量、CSP/占位/图标存在性。
- 新增 jsdom DOM 集成测试（作答/收藏/搜索/分页/表格/反馈/导入导出合并/模考）。
- 新增 Chromium E2E：作答、收藏、搜索、分页、表格、反馈、导出、模考、离线缓存、390px 无横向溢出、console 无错（19 项）。
- CI 新增 `.github/workflows/ci.yml`：lint + 单元 + 集成 + 构建 + 浏览器 E2E。
- 补 `LICENSE`（MIT，代码部分）与 `docs/ARCHITECTURE.md`。

### 遗留边界
- 721 道可展示大题缺答案/解析；选择题与有答案大题未逐题核定；20 组重复签名、套卷内嵌副本保留未删。
- 仅 debug 签名；无设备条件下未做实机安装；导入文件选择器未在浏览器端到端驱动（合并逻辑由集成测试与单测覆盖）。

## v4.0.0 — 工程化重构（首轮）

### 数据与架构
- 基线 9.3 MB 单 HTML 拆分为：`src/data/` 分块 JSON（manifest + 10 个选择题科目块 + 大题 + 知识点 + 套卷）、`src/js/` 数据/纯逻辑/视图/装配分层、`src/css/` 四段样式。
- 懒加载：manifest 先行渲染清单题量；选择题按科目块按需载入；大题/知识点/套卷进入对应页面时取一次；inflight 去重，已载入块缓存于注册表。
- 题库资产原样保留：未删题、未改答案；字段覆盖与缺陷以 `scripts/baseline-measure.js` 实测为准。

### 安全与渲染
- 所有进入 HTML 上下文的题库字段统一走 `escape.js` 转义；属性值走属性转义；多行解析先转义再转 `<br>`。代码块与题干文本用 `textContent` 挂载。
- 修复基线分析面板中字符串 id 被 `parseInt` 转数字导致匹配失败的问题（统一 `String(id)` 成员判断）。
- 持久化写入前做类型与去重清洗；损坏快照回退空状态，不中断应用。

### 功能闭环
- 选择题顺序/随机/错题重练、套卷刷题、模拟考试、错题本、收藏本、进度统计、筛选搜索、JSON 导出/导入合并、清除记录二次确认。
- 旧存储键 `cquiz_v15` 自动迁移到 `cquiz_v16` 并回写新键。

### 测试与工程
- 新增零依赖 `node:test` 单元测试：转义/XSS、题库查询筛选搜索、存储持久化与迁移清洗、数据完整性校验（24 项）。
- 新增构建脚本（分块 / 单文件两种模式）、性能实测脚本、基线体检脚本；共享状态机提取器取代四份复制脚本。
- 部署工作流移至正确路径 `.github/workflows/pages.yml`：CI 先跑测试，再构建 `dist/` 发布 Pages。
- PWA：Web Manifest、SVG 图标、Service Worker 运行时缓存（仅 HTTP 分块模式注册）。
- 可访问性：`lang`、跳转链接、`visually-hidden` 标签、按钮化控件、aria 标签；viewport 不再禁用缩放。

### 修复的基线问题
- 根目录错误放置的 `pages.yml`（Actions 不识别）→ 正确工作流路径。
- 0 B 空 `download` 文件与 README 中「download/ 题库目录」的失实描述移除；题量口径统一为实测 7442 / 750 / 43 / 49。
- 旧硬编码题量（1856、645 等）与「七千余题」模糊表述移除，题量一律来自 manifest 与注册表实测。

### 未解决 / 遗留
- 722 条大题缺答案解析、`big_418` 空题干、20 组重复签名、套卷内嵌副本（详见 README「已知遗留」）。
- 答案正确性未逐题核对，不在应用与文档中承诺准确率。
- 操作大题仅对照自评，无上机仿真；无设备条件下未做实机安装验证。
