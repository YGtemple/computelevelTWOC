# 可访问性与移动体验审计（第三轮）

审计日期：2026-11-29。方法：静态源码核查 + jsdom 集成 + 真实 Chromium 390px/1280px E2E。结论用于登记现状与待办，不替代正式无障碍合规审计（WCAG 评估、屏幕阅读器实测）。

## 1. 已具备

### 可访问性

- **跳转链接**：页首 `skip-link` 跳到 `#mainContent`。
- **语义与标签**：搜索框、反馈说明、文件输入框均有 `visually-hidden` 关联 `<label>`；弹窗 `role="dialog"` + `aria-modal` + `aria-labelledby`；图标按钮带 `aria-label`。
- **状态表达**：折叠头 `aria-expanded`；题卡 `role="button"` + `tabindex="0"`；导航 `aria-label`。
- **键盘操作（答题页）**：A/B/C/D 作答、←/→ 翻题、F 收藏、W 错题、E 详细解析、L 题卡列表。
- **颜色之外的信息**：对错同时用文字（✓ 已做对 / ✗ 已做错）与文案徽标，不只靠红绿区分。
- **文本转义**：题库字段经转义纯函数处理，不存在注入导致的屏幕阅读器乱序风险（转义向量有单测回归）。

### 移动体验

- **视口**：`viewport` meta；E2E 在 390×844（deviceScaleFactor 2）下断言无横向溢出（scrollWidth ≤ clientWidth + 2）。
- **布局**：底部三键导航；响应式断点在 `responsive.css`；触控条目为整行可点。
- **离线**：分块产物注册版本化 SW，E2E 断网重载仍由缓存渲染；单文件包可离线打开。
- **窄屏回归**：E2E 覆盖 390px 首页与列表无溢出。

## 2. 发现的问题与待办

| 编号 | 问题 | 影响 | 处置状态 |
| --- | --- | --- | --- |
| A11Y-1 | 部分 `role="button"` 的 `div` 仅绑定 click，未处理 Enter/Space 键激活 | 键盘用户无法触发卡片类条目 | 已处置：`app.js` 全局 keydown 委托，Enter/Space 对 `[role="button"][tabindex="0"]` 合成 click（原生 `<button>` 由浏览器默认激活，不重复触发） |
| A11Y-2 | 未做系统化颜色对比度测量 | 低对比文本在强光/色弱场景下可读性存疑 | 第四轮已处置：`scripts/a11y-check.js` 在真实 Chromium 下遍历可见文本，按 WCAG 比值抽检前景/背景（正文 ≥4.5、大字 ≥3.0），0 处不足；渐变/图片背景上的白字列为人工复核项 |
| A11Y-3 | 焦点环样式依赖浏览器默认，未在各视图统一聚焦可见性 | 键盘焦点位置不醒目 | 部分处置：`app.css` 已加全局 `:focus-visible` 2px 描边；各视图自定义焦点态待后续收口 |
| A11Y-4 | 未用屏幕阅读器（TalkBack/NVDA）实测 | 朗读顺序、按钮命名完整性未验证 | 待办：设备/模拟器条件具备后补测 |
| MOB-1 | 大题/套卷长列表为分页切片，未做虚拟滚动；单页条目数受 `pageSize` 约束 | 低端机长列表渲染压力可控，但滚动上千条仍有成本 | 已知限制，暂不引入虚拟滚动；第四轮以 `tests/e2e/list-baseline.js` 采样 DOM 节点数 / JS 堆 / 长任务 / 单页条目数作为基线门禁兜底 |
| MOB-2 | 模考大题分区在 WebView 内的系统返回/导航行为未真机验证 | 回退栈在原生壳内可能与 Web 历史不一致 | 待真机验证后回填 |

## 3. 本轮新增视图的审计要点

- 大题分层切换（`#bigViewTabs`）：两个按钮同组切换默认/自评分区，当前态靠 `.active` 类，并已带 `aria-pressed`；`role="tablist"` 语义待后续收口。
- 去重视图开关（`#dedupToggle`）：按钮标题说明了台账保留语义，并已带 `aria-pressed`。
- 导入文件框 `#importFile`：`hidden` 但保持可被脚本 `uploadFile` 触达；标签已关联。

## 4. 复测命令

- 浏览器侧：`npm run test:e2e`（含 390px 溢出、console/pageerror 断言）。
- 可访问性自动化：`npm run test:a11y`（语义 / 对比度 / 键盘激活）。
- 长列表基线：`npm run test:list`（DOM / 堆 / 长任务 / 单页条目）。
- CSP 复核：`npm run test:csp`（分块 + 单文件，0 违规）。
- DOM 侧：`npm run test:integration`。
- 改动上述待办后，须回到本表更新状态与证据。
