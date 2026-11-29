/**
 * ui.js — 视图层装配入口。
 *
 * 具体视图边界拆分在 `ui/` 目录：
 *   core.js     状态 / DOM helpers / 路由 / 分页 / 共享卡片
 *   markdown.js 知识点简易 Markdown 渲染
 *   home.js     主页统计、科目筛选、来源披露、去重视图
 *   lists.js    专项 / 知识点 / 套卷 / 大题分层 / 错题收藏列表
 *   detail.js   知识点详情 / 大题详情
 *   quiz.js     作答核心 / 选项判分 / 题卡面板 / 复习入口
 *   mine.js     我的页 / 考试指南 / 统计与学习分析
 *   mock.js     模拟考试组卷、计时、交卷估算
 *   feedback.js 反馈弹窗 / 进度导出导入 / 清空确认
 *
 * 依赖注入与原单体一致：bank、store、loader、C、esc、doc、win。
 */
'use strict';

(function (global) {
  function createUI(deps) {
    const scope = global.CQ_UI_CORE.createScope(deps);
    [
      global.CQ_UI_MARKDOWN,
      global.CQ_UI_HOME,
      global.CQ_UI_LISTS,
      global.CQ_UI_SEARCH,
      global.CQ_UI_DETAIL,
      global.CQ_UI_QUIZ,
      global.CQ_UI_MINE,
      global.CQ_UI_MOCK,
      global.CQ_UI_FEEDBACK,
    ].forEach(mod => mod.attach(scope));
    return scope.api;
  }

  global.CQ_UI = { createUI };
})(window);
