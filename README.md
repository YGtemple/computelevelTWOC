# computelevelTWOC · 计算机等级考试刷题题库

离线优先的 NCRE 二级刷题应用：选择题、操作大题、知识点与套题浏览练习；刷题进度、错题本、收藏全部保存在本机浏览器，不上传任何个人数据。

> 本仓库为重构后的工程化版本。题库字段沿用基线资产，未删题、未改答案；题目为整理练习与套题保留件，**不是教育考试院发布的官方完整题库，答案准确率未经官方校验**，请以考试大纲和官网试题选登为准。

| 桌面首页 | 390px 窄屏 |
| --- | --- |
| ![桌面首页](docs/screenshots/home-desktop.png) | ![窄屏首页](docs/screenshots/home-narrow.png) |

## 题量口径（实测，来自 `src/data/manifest.json`）

| 类别 | 数量 | 说明 |
| --- | ---: | --- |
| 选择题 | 7442 | 按 10 个科目分块，按需加载 |
| 操作大题 | 原始 750（可展示 749） | 1 条空题干（`big_418`）已在注册层过滤并记入排除台账；仅题干阅读与参考答案对照自评，不在 Web 内仿真上机 |
| 知识点 | 43 | 含解题思路、涉及知识点、易错点、拓展；Markdown 管道表渲染为语义表格 |
| 套卷 | 49 | 题目/大题以共享 ID 引用顶层题库；顶层未命中的副本入旁路共享注册表 |

> 可展示大题中 28 道有参考答案，**721 道缺答案/解析，仅可对照题目自评**；选择题与有答案大题的内容正确性**均未逐题核定**，界面与文档不承诺答案正确率。

- 选择题按科目：C 语言 1691、计算机网络 1344、Java 1274、公共基础 982、WPS Office 719、MS Office(一) 468、MS Office(二) 422、Linux 297、Python 243、其他/综合 2。
- 答案分布：A 2285、B 1838、C 1757、D 1562（仅统计分布，不代表答案正确）。
- 练习列表按「题干+选项+答案」签名去重后为 7422 题；首页与统计口径展示原始条目数 7442。

## 功能

- 选择题：顺序（未做优先）、随机（避开近期重复）、错题重练、套卷组卷、模拟考试（20 选择 + 有参考答案大题对照）。
- 大题分层：默认「有参考答案」分区；仅自评缺答案大题进入独立「仅自评 · 暂无答案」分区，不混入默认练习入口；模考组卷的大题同样只取自有参考答案池，仅自评大题不进模考、不自动判分。
- 选择题默认去重视图：同题同选项同答案的重复签名每组保留首条，原始台账保留可切回；20 组重复签名见完整性台账。
- 错题本、收藏本、答题记录与正确率统计，本地持久化（存储键 `cquiz_v16`，可从旧键 `cquiz_v15` 迁移）。
- 科目 / 标签 / 高频中频低频 / 精选筛选，跨选择题、大题、知识点关键词搜索。
- 四级解析：解题思路、涉及知识点、易错点、拓展；题目复制到剪贴板。
- 套卷真题、操作大题对照答案、知识点详情与关联题目。
- 进度备份 JSON 导出 / 导入合并（firstCorrect 保留、作答次数累加、错题/收藏去重并集）；清除全部记录有二次确认。
- 长列表分页：大题 / 套卷 / 收藏错题 / 专项 / 知识点按页切片渲染，避免一次入 DOM 全量卡片。
- 问题反馈 / 题目更正入口：选择题与大题详情、「我的」菜单均可打开反馈弹窗，本地生成含编号/科目/类型/说明的文案并复制到剪贴板，**不联网上传**。
- 响应式布局、键盘快捷键（A–D 作答、←/→ 翻题、F 收藏、W 错题、E 解析、L 列表）、跳转链接与无障碍标签。
- PWA：Web Manifest + 192/512 PNG 位图图标；SW 版本化预缓存核心资产，升级时清理旧缓存；分块产物支持离线打开。

## 目录结构

```
src/
  index.html          可访问骨架（语义化、跳转链接、aria 标签）
  js/
    constants.js      科目/题型/标签等常量映射（纯常量）
    escape.js         HTML/属性/换行转义纯函数
    bank.js           题库注册表、查询、筛选、搜索、统计、完整性校验
    store.js          进度/错题/收藏持久化与旧键迁移、脏数据清洗
    loader.js         manifest 先行、按科目块懒加载、inflight 去重
    ui.js             视图装配入口（createUI 组装 ui/ 子模块）
    ui/               core/markdown/home/lists/search/detail/quiz/mine/mock/feedback 视图模块
    app.js            装配、事件委托、键盘快捷键、启动引导、SW 注册
  css/                base / components / responsive / app 四段样式
  data/               manifest.json、choice/<cat>.json、big.json、knowledge.json、papers.json
scripts/
  perf-measure.js     Web 性能预算实测（体积、解析、查询、校验耗时）
  perf-gate.js        性能门禁：实测后断言全部预算通过
  lint.js             静态门禁：语法解析、危险动态执行、硬编码题量、CSP/占位/图标/脚本存在
tests/
  *.test.js           node:test 单元测试（纯逻辑、转义、数据完整性、存储合并、分层与去重）
  integration/        jsdom DOM 集成测试（作答/收藏/搜索/分层/分页/表格/反馈/导入导出/模考）
  e2e/               Chromium 真实浏览器 E2E（分层/去重/文件选择器导入/离线缓存/窄屏/console 无错）
docs/                  ARCHITECTURE、PRIVACY-SECURITY、NATIVE-BRIDGE、A11Y-MOBILE-AUDIT；screenshots/
CONTRIBUTING.md       贡献指南与提交前检查清单
.github/workflows/    pages.yml 部署；ci.yml 测试 + 性能门禁 + E2E + Android debug 构建/签名校验
```

## 本地运行

Node ≥ 18；首次按 lockfile 洁净安装：`npm ci`。

```bash
# 静态门禁 + 单元测试 + jsdom 集成测试
npm test

# 分层运行：单元 / 集成 / 性能门禁 / 真实浏览器 E2E
npm run test:unit
npm run test:integration
npm run test:perf
npm run test:e2e

# 构建分块静态产物到 dist/；单文件离线包到 dist-single/
npm run build
npm run build:single

# 性能实测（结果写入 artifacts/reports/perf-web.json）
npm run measure

# 门禁失败关闭负例探针：异常夹具必须 exit 1，真实数据 exit 0
npm run test:negative
```

本地预览分块产物：在 `dist/` 下起任意静态服务器（如 `python3 -m http.server`），浏览器打开对应地址即可。直接双击 `dist/index.html` 时，分块 JSON 的 `fetch` 受 file:// 限制；离线单文件包可直接从磁盘打开。

## 已知遗留（基线带入，未擅自删改）

- 可展示的 749 道大题中 721 道缺参考答案与解析，仅自评；`big_418` 空题干已在注册层过滤并记入 `excluded` 台账，原始 JSON 未删。
- 选择题与 28 道有答案大题的内容正确性未逐题核定；应用不标注「答案已校验正确」。
- 20 组同题同选项同答案的重复签名条目，保留未删。
- 套卷题目已规范化为共享 ID 引用：选择题 968 处引用中 887 处按 id、17 处按签名命中顶层库，64 处（58 个唯一副本）入 `paper-only-choice` 旁路注册表；大题 23 处全部按签名命中顶层库。原始 `papers.json` 内嵌副本保留在 `src/data/` 未改，逐处映射见 `paper-copy-round4.json`。
- 操作题依赖桌面 Office / 编译环境，本应用不提供上机仿真与自动评分。
- debug APK 可复现性以内容成员为准：两次构建的成员名集合与解压内容哈希一致；整包字节因 ZIP 对齐/打包顺序/签名块等 debug 元数据非确定，**不宣称整包 sha256 或体积一致**。内容级比对见 `artifacts/reports/apk-repro-round5.json`；未做固定时间戳/对齐/确定性签名的可复现构建。

## 边界声明

- 不做押题、原题命中率、通过率等无官方背书的承诺；不开发重型上机操作题仿真。
- 应用不包含账号体系、云同步、广告、统计埋点或第三方网络请求。
- 题干中出现的邮箱、网址、手机号均为考试场景虚构样例，非真实个人信息。
