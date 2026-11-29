# QA 状态与线上回归记录

## 当前结论

**此前展示的 9.08/10 不得继续作为当前 `main` 线上版本的质量结论，也不再使用“全部完成”表述。**

该分数来自此前本地单文件版本的功能、体验、打包三路评审；当前线上已是后续 v4.2.0 模块化重构，评审对象并不相同。本文件只记录当前版本实际复现、修复和验证范围，不在缺少新一轮独立评审时自行恢复或抬高分数。

## 2026-11-29 线上精确回归

| 案例 | 未修复版本的实际表现 | 根因 | 本次验证 |
| --- | --- | --- | --- |
| 作答后刷新统计 | 作答后为“已做 1 / 今日 1 / 连续 0”，真实 Chromium reload 后为“已做 1 / 今日 0 / 连续 0” | `todayCount/todayDate` 仅存在 UI 内存态；store 清洗时不保留；`streakDays` 只有读取、没有写入 | store 新实例往返单测 + Puppeteer 真实 `page.reload()` 后三项均为 1 |
| 搜索实体泄漏 | `RandomAccessFile` 相关搜索结果的可见 `textContent` 含字面 `&nbsp;` | 题库旧编码文本先经 `escapeHtml` 再拼 `innerHTML`，形成二次编码；`textContent` 路径也不解码 | 搜索“指针”全结果检查 + `RandomAccessFile` 精确条目检查 |
| “算法的有穷性”解析 | 作答后解析可见文本含 6 个字面 `<br>`，真实 `<br>` 元素为 0 | 解析使用 `textContent` 直挂旧 HTML 片段 | 精确搜索并作答该题；断言可见文本无 `<br>`，且真实换行元素不少于 3 个 |

全量数据审计在题干、选项、解析和大题字段中发现 18,174 处相关实体或字面换行残留。修复必须落在统一安全显示层，不修改题库 JSON，也不只替换两个样例。

## 为什么旧 QA 漏掉

1. **统计测试只验证作答后的即时状态与 `answered` 持久化**，没有在同一浏览器页面执行真实 reload 后同时断言“已做 / 今日 / 连续打卡”。jsdom 的新 store 往返也不能替代浏览器刷新回归。
2. **转义测试把“安全转义”误当成“显示正确”**：检查 `innerHTML` 是否包含 `&lt;script&gt;`、`&amp;` 等，可以发现 XSS，却不能发现用户最终看到字面 `&nbsp;` 或 `<br>`。缺少可见 `textContent` 与真实换行元素断言。
3. **样例覆盖不足**：未使用线上报告的“指针 / RandomAccessFile / 算法的有穷性”精确数据与操作链，搜索前 20 条截断还可能掩盖后面的异常条目。
4. **评审对象错位**：旧单文件评分被错误地沿用到了后续模块化线上版本。CI 全绿也只能证明现有测试通过，不能证明未覆盖路径无缺陷。

## 本次修复边界

- 统计字段由 store 显式持久化；仅首次作答计入今日，同日重复不增，跨本地日清零，昨天连续递增，断档重置；过期旧连续天数在加载时清零。
- 题库旧编码统一经安全显示助手处理：字面 `<br>` 转换行，白名单实体解码，随后按上下文重新转义或赋给 `textContent`。属性仍使用独立属性转义，不放开任意题库 HTML，避免 XSS。
- 离线 Service Worker 缓存名加入每次构建的内容指纹，避免相同版本号下的旧 JS 被缓存优先策略长期保留。
- 不修改 `src/data`、题干、选项、答案、解析的源文件内容；不改变题目分类和数量。

## 验证记录

- 未修复基线：单元/集成 53/53 通过，但上述浏览器缺陷仍存在，证明旧测试覆盖不足。
- 最终本地结果：`npm test` 的 lint、单元与集成 **68/68 通过**；`npm run build` 成功；真实 Chromium `npm run test:e2e` **30/30 通过**，包含真实 reload、两项精确显示案例、缓存内容指纹、断网重载和 390px 移动布局。
- 修复提交：[`5939ffec6d63641207293b64bc111629d67c23dc`](https://github.com/YGtemple/computelevelTWOC/commit/5939ffec6d63641207293b64bc111629d67c23dc)。
- 远端 [CI #8](https://github.com/YGtemple/computelevelTWOC/actions/runs/46277612104)：**Success**，`test / e2e / android` 三个 job 全部成功。
- [Pages #6](https://github.com/YGtemple/computelevelTWOC/actions/runs/46277855917)：由上述 CI 成功后触发，**build / deploy 均 Success**。
- 线上真实 Chromium 复验通过：搜索“指针”27 条可见结果的字面实体/`<br>` 为 0；`RandomAccessFile` 7 条结果无字面 `&nbsp;`；“算法的有穷性”解析含 6 个真实 `<br>`、无字面 `<br>`。保留旧已答 1 题，新答 1 题后为“已做 2 / 今日 1 / 连续 1”，真实 reload 后仍为 2 / 1 / 1。
- 旧 Service Worker 控制的页面首次仍可能显示旧内容；本次通过**正常 reload 一次**让新 SW 接管后即通过，未手工清除缓存。线上新缓存名为 `computelevel-v4.2.0-a36a1a362d70`。

## 既有 v1.0.0 安装包的实机补测（Main 提供）

- **Windows EXE**：单文件便携版下载至 `D:\豆包产物\计算机等级考试刷题`，SHA-256 `0ADA8AC68545BEFB93453A2D092C0933D77503F2713982824C75B0649ED9A3C8`；实际启动成功。顺序刷题答对 Python 变量名题后，关闭并重开仍保留“已做 1 / 正确率 100% / 今日做题 1”。
- **Android APK**：同目录 APK 的 SHA-256 为 `772D5182E8F7C79C2FAA5E68304C48487C0732223A15C801AB766327B26C9297`；在 **MuMu 模拟器 Android 12、720×1280** 实际安装 Success，包名 `org.openquiz.leveltwoc`。答对同题并 force-stop 后重开，仍保留“已做 1 / 正确率 100% / 今日做题 1”。
- 因上述实测，**旧 v1.0.0 的“EXE/APK 从未启动验证”限制已解除**；但 MuMu 不是实体 Android 手机，不能扩大写成实体手机验证。
- 两端 v1.0.0 首页连续打卡仍显示 0，证明该缺陷跨端存在。修复后的 v1.0.1 新包须重新由 Main 复测；旧包结果不自动继承给新包。

## 同步重建的 v1.0.1 安装包（待 Main 复测）

旧 v1 单文件源码已补齐连续打卡的本地日期持久化，版本升为 1.0.1；22 项打卡断言通过，题库区间逐字节未变。三包均在干净 worktree 重建并完成解包一致性、APK 签名/权限、PE/asar 与无头 Chromium 检查，但云主机无 Wine/adb，**不能标记新包已通过运行时实测**。

| 新包 | SHA-256 |
| --- | --- |
| Windows 单文件 portable EXE | `44dabca65b8e8be21cdc1024f2ce068b726d02c09405e357d477c16600bdc843` |
| Windows 目录 ZIP | `465267a9c937b8882e419999f3e13e8db4e82ca39d357704894917046c6db229` |
| Android universal APK | `2d03e3ee2ffd1efd43146790d71a7f0fe29a23e7ed3c49469718f017b2e8c334` |

APK 包名保持 `org.openquiz.leveltwoc`，versionCode 10001 / versionName 1.0.1；Windows 包未做正式代码签名，APK 使用本地一次性 debug 密钥。完整构建与复测清单见随包《TEST-REPORT-1.0.1》。

## 保留的验证边界

本次网页修复已有自动化线上复验，仍待 Main 按计划人工复测；v1.0.1 新 EXE/APK 也待 Main 在 Windows 与 MuMu 复测。旧 v1.0.0 的实机结果、本轮 CI/Pages 结果和新包的静态结果分别记录，不相互冒充。
