# 架构说明（computelevelTWOC）

## 1. 分层与职责

应用为纯静态前端，零运行时依赖；代码按「数据 / 纯逻辑 / 视图 / 装配」分层，模块经浏览器全局对象装配，Node 侧同一套文件可被测试直接 require。

```
src/js/
  constants.js  常量映射：科目名、题型名、知识点标签、考试指南；APP_VERSION
  escape.js     转义纯函数：escapeHtml / escapeAttr / nl2brEsc / asText
  bank.js       题库注册表与纯逻辑：查询、筛选、搜索、统计、完整性校验、大题过滤台账、签名去重
  store.js      进度持久化：读写、旧键迁移、脏数据清洗、导出快照、导入冲突合并
  loader.js     懒加载：manifest 先行，选择题按科目块载入，大题/知识点/套卷取一次，inflight 去重
  ui.js         视图装配入口：createUI(deps) 组装各视图模块，返回 api
  ui/
    core.js     状态、DOM helpers、分页框架、路由、共享卡片、进度条 CSSOM 赋值
    markdown.js 知识点简易 Markdown 渲染
    home.js     主页统计、科目筛选、来源披露、去重视图开关、预览卡片
    lists.js    专项 / 知识点 / 套卷 / 大题分层 / 错题收藏列表与筛选搜索
    search.js   全局搜索分组结果与结果面板
    detail.js   知识点详情 / 大题详情
    quiz.js     作答核心、选项判分、题卡面板、复习入口
    mine.js     我的页、考试指南、统计与学习分析
    mock.js     模拟考试组卷、计时、大题分区、交卷估算
    feedback.js 反馈弹窗、进度导出/导入、清空确认
  app.js        装配：依赖注入、事件委托、键盘快捷键、启动引导、SW 注册
src/css/        base.css 基础与变量 · components.css 组件 · responsive.css 断点 · app.css 业务样式
src/data/       manifest.json、choice/<cat>.json、big.json、knowledge.json、papers.json
```

依赖方向：`app.js → ui.js → ui/* → (bank/store/loader/escape/constants)`；视图模块不直接读写 `window.localStorage`，不直接拼全局题库，全部经注入接口；跨模块调用经 `scope.api` 在调用时解析，避免模块间循环引用。

## 2. 数据流

1. `app.js` 启动：`store.load()` 恢复进度 → `loader.init()` 注册 manifest → `ui.renderHome()`。
2. 首页统计取 manifest 题量；选择题块在空闲预载或进入专项/刷题时按需 `ensureChoice(cat)`。
3. 大题、知识点、套卷在进入对应页面时各取一次，缓存于 `bank.registry`；套卷以共享 ID 引用顶层题库，顶层未命中的副本登记到 `paper-only` 旁路注册表回退命中。
4. 作答：`selectOption` → `store.recordAnswer`（`selected/correct/firstCorrect/count/time`）→ `renderQuestion` 回写视图与统计。
5. 导出：`store.exportSnapshot()` 生成 `{app, schema, exportedAt, answered, wrongs, favorites}`；导入经 `sanitize` 清洗后按 id 合并（firstCorrect 取或、correct 取或、count 累加、time 取最近，错题/收藏去重并集）。

## 3. 数据过滤与可信度台账

- `bank.bigUsable(b)`：标题与题干均去空白后非空才进入可展示集合；空题干条目进入 `registry.excluded`（`{id, kind:'big', reason:'empty-question', raw}`），原始条数记 `rawBigCount`，原始数据不从 JSON 删除。
- 可展示大题按可信度分两层：`bigWithAnswer()`（收录参考答案）进默认分区；`bigWithoutAnswer()` 进「仅自评 · 暂无答案」分区，卡片打徽标，详情明示「仅可对照自评，不自动判分，准确性未经逐题核定」。两层互斥，默认入口不混入缺答案大题；模考组卷的大题同样只取自 `bigWithAnswer()` 池，仅自评大题不进模考、不自动判分。
- 选择题签名去重：`questionSignature`（题干+选项+答案归一化），`duplicateGroups()` 保留重复台账（每组 id 列表，原始题不删），`deduplicatedChoice()` 为默认去重视图每组保留首条；可切换回原始视图。
- 完整性校验 `bank.validate()` 输出异常清单：重复 id、空题干、选项非法、答案非法/越界、重复签名组、大题排除/缺题干/缺答案/缺解析；只登记不改写数据。

## 4. 长列表策略

五个列表（大题 / 套卷 / 收藏错题 / 专项 / 知识点）在视图层分页切片：`pageSlice` 按 `state.pageSize` 取当前页，`pagerHtml` 生成分页器，`goPage` 切换页码；筛选与关键词切换时 `resetPage` 回到第一页。分页为一次性渲染当前页切片，未做虚拟滚动。

## 5. 构建产物

`scripts/build.js` 两种模式：

- **分块 `dist/`**：外部 CSS/JS/JSON 按需 fetch；注册 Service Worker；产出 `manifest.webmanifest` 与 `sw.js`。
- **单文件 `dist-single/`**：CSS/JS/数据全部内联进 `index.html`，移除分块目录与 SW 注册，可从磁盘打开；数据键名同时兼容带/不带 `.json` 两种查找方式。

SW：缓存名 `computelevel-v<APP_VERSION>`；install 预缓存 shell/manifest/图标/css/js；activate 删除旧 `computelevel-*` 缓存并 claim；fetch 仅处理同源 GET，运行时缓存回退网络。

## 6. 测试分层

| 层 | 位置 | 覆盖 |
| --- | --- | --- |
| 静态门禁 | `scripts/lint.js` | 语法解析、禁 eval/new Function/document.write、源码不硬编码题量、CSP/占位/图标存在 |
| 单元测试 | `tests/*.test.js` | 转义向量、题库查询/筛选/搜索/校验、存储迁移/清洗/导入合并 |
| 定向 fuzz | `tests/fuzz.test.js`（固定种子） | 转义随机串、快照导入冲突合并、旁路解析随机引用、结构校验非法样本、大题分区互斥穷尽 |
| 隔离守护 | `tests/isolation.test.js` | 有答案/仅自评两区互斥穷尽（28/721/749），源码守护模考与默认池只取有答案 |
| 门禁负例探针 | `scripts/negative-probe.js`（`npm run test:negative`） | 异常夹具经真实门禁断言 exit 1，真实数据 exit 0，静态扫描各门禁含退出 1 路径 |
| DOM 集成 | `tests/integration/dom.test.js`（jsdom） | 首屏披露、作答、收藏、搜索、分页、知识点表格、反馈弹窗、导出导入合并、模考 |
| 浏览器 E2E | `tests/e2e/puppeteer-e2e.js`（Chromium） | 作答/收藏/搜索/大题分层/去重台账/分页/表格/反馈/导出/文件选择器导入/模考/离线缓存/390px 窄屏/console 无错 |
| 性能门禁 | `scripts/perf-gate.js` | 先实测再断言体积/解析/查询/校验全部预算通过 |

命令：`npm ci` 洁净安装；`npm test`（lint + 单元 + 集成）；`npm run test:unit`、`npm run test:integration`、`npm run test:e2e`、`npm run test:perf`、`npm run test:negative`；`npm run build`、`npm run build:single`、`npm run measure`。

## 7. 安全边界

- 所有进入 HTML 的题库字段经转义函数；属性走属性转义；纯文本节点用 `textContent`。
- CSP meta：`default-src 'self'`；`script-src 'self'`（分块产物脚本全部外链；单文件内联脚本块以 `sha256` 哈希源放行，无 unsafe-inline）；`style-src 'self'`（样式全部外链；单文件内联样式块以 `sha256` 哈希源放行，动态 display/色条/进度宽度走受控状态类，无 CSSOM 内联写入，无 unsafe-inline）；img 含 data:/blob:，connect-src 'self'，`base-uri 'none'`，`form-action 'none'`。
- 无账号、无云同步、无遥测、无第三方请求；导出快照不含身份字段。
- Android 壳 `allowBackup=false`，`networkSecurityConfig` 全局禁止明文流量且无放行域名；当前仅 debug 签名，未做 release 签名与混淆，无设备条件下不实机运行。
