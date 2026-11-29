# 贡献指南（computelevelTWOC）

## 1. 环境与命令

- Node.js ≥ 18；依赖见 `package.json`（devDependencies：jsdom、puppeteer-core）。
- 首次安装：`npm ci`（按 `package-lock.json` 洁净安装）。
- 常用脚本：

| 命令 | 作用 |
| --- | --- |
| `npm run lint` | 零依赖静态门禁：语法解析、禁危险动态执行、禁硬编码题量、CSP/占位/图标/脚本存在性 |
| `npm test` | lint + 单元测试 + jsdom 集成测试 |
| `npm run test:unit` | 仅单元测试 |
| `npm run test:integration` | 仅 jsdom DOM 集成测试 |
| `npm run test:regression` | 单元 + 集成回归合集 |
| `node tests/e2e/single-smoke.js` | 单文件离线包严格 CSP 哈希核对 + 真实浏览器启动冒烟 |
| `npm run test:e2e` | 真实 Chromium 端到端（需本地 Chromium，`CHROME_BIN` 可覆盖） |
| `npm run test:perf` | 先实测性能再断言全部预算通过 |
| `npm run test:coverage` | 核心模块 + 汇总测试覆盖率门禁 |
| `npm run test:bundle` | 应用外壳（HTML/JS/CSS）包体积门禁，题库数据不计入外壳预算 |
| `npm run test:list` | 长列表 DOM 节点 / JS 堆 / 长任务 / 单页条目基线门禁 |
| `npm run test:a11y` | 语义 / 对比度 / 键盘激活可访问性自动化 |
| `npm run test:csp` | 分块 + 单文件产物严格 CSP 浏览器复核（0 违规） |
| `npm run test:integrity` | 数据完整性 / 分层 / 套卷共享引用台账 |
| `npm run test:negative` | 门禁失败关闭负例探针：异常夹具必须 exit 1、真实数据 exit 0、各门禁均有退出 1 路径 |
| `npm run build` | 分块产物 `dist/` |
| `npm run build:single` | 单文件离线包 `dist-single/` |
| `npm run measure` | 性能实测并写 `artifacts/reports/perf-web.json` |

## 2. 代码结构约定

- 分层：`constants/escape`（纯函数）→ `bank/store/loader`（数据与持久化）→ `ui/`（视图）→ `app.js`（装配）。
- 视图模块在 `src/js/ui/`，按真实页面边界拆分；新视图优先归属既有模块，跨模块复用的助手放 `core.js`。
- 依赖注入：视图不直接读写 `window.localStorage`、不直接取全局题库，统一经 `createUI(deps)` 注入的 `bank/store/loader/C/esc/doc/win`。
- 所有进 HTML 的题库字段必须走转义：文本 `escapeHtml`、属性 `escapeAttr`、多行 `nl2brEsc`；纯文本节点用 `textContent`。
- 运行时代码不得硬编码题量数字；题量一律来自注册表/manifest（lint 门禁会拦截）。

## 3. 提交前检查清单

1. `npm test` 全绿；
2. `npm run test:e2e` 在本地 Chromium 通过；
3. `npm run test:perf` 预算全部在阈值内；
4. `npm run build` 与 `npm run build:single` 均成功；
5. 新增/改动页面在 jsdom 集成或 E2E 有对应断言；
6. 不引入遥测、账号、第三方请求或运行时框架依赖。

## 4. 数据可信度约束（重要）

- 题库为整理练习件，**答案未逐题核定**；代码与文案不得出现「答案已校验正确」「官方答案」类表述。
- 缺参考答案的大题只能进入「仅自评」分区，不提供自动判分；不得把缺答案条目混入默认练习入口。
- 重复签名条目默认去重视图隐藏，但**原始台账必须保留**，不得在注册层删题；过滤/排除条目登记到 `registry.excluded` 并保留原始记录。
- 修正题目内容须在数据层留痕；前端不伪造正确率、通过率或官方成绩。

## 5. Android 壳

壳工程在 `capacitor-app/`，独立 `package-lock.json`。原生桥接现状与限制见 `docs/NATIVE-BRIDGE.md`。本轮不产出 release/AAB，不创建发布 keystore；debug 签名仅供本地验证。
