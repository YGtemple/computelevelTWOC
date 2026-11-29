/**
 * escape.js — 输出转义工具（纯函数，无 DOM 依赖，可在 Node 与浏览器复用）。
 *
 * 基线中题干、解析、标签、套题名称等大量字段通过模板字符串拼进 innerHTML，
 * 仅个别位置调用 escapeHtml，存在存储型 XSS 面。所有进入 HTML 上下文的
 * 外部数据必须经过本模块转义；代码块/题干保留换行时用 nl2brEsc。
 */
'use strict';

const ESCAPE_HTML_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

/** 转义 HTML 文本上下文（元素内容）。null/undefined → 空串。 */
function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"'`]/g, ch => ESCAPE_HTML_MAP[ch]);
}

/** 转义 HTML 属性上下文（双引号包裹的属性值）。 */
function escapeAttr(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, ch => ESCAPE_HTML_MAP[ch]);
}

/** 先转义，再把换行转成 <br>；用于解析/题干等多行纯文本。 */
function nl2brEsc(value) {
  return escapeHtml(value).replace(/\r?\n/g, '<br>');
}

/** 安全渲染代码片段：交给调用方用 textContent 挂载时不再转义。 */
function asText(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

const escape = { escapeHtml, escapeAttr, nl2brEsc, asText };

// 浏览器全局挂载；Node 导出供测试。
if (typeof window !== 'undefined') window.CQ_ESCAPE = escape;
if (typeof module !== 'undefined' && module.exports) module.exports = escape;
