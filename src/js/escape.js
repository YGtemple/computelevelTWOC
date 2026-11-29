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

/**
 * 旧版题库片段实体白名单。题库 JSON 中的题干/选项/解析/大题题干是作者预编码的
 * HTML 片段：纯文本特殊字符已写成实体，换行/排版写成真实标签。这里只解码白名单
 * 命名实体与合法数字字符实体；未知实体（如代码里的取地址写法 &a;）原样保留，
 * 其 & 随后由 escapeHtml 转义，不会被当成合法实体解码。
 */
const BANK_ENTITY_DECODE = {
  nbsp: '\u00A0',   // 不换行空格
  ensp: '\u2002',   // 半角空格
  emsp: '\u2003',   // 全角空格
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
};

/** 解码旧片段中的白名单实体；非法/未知实体保留原样（后续转义其 &）。 */
function decodeBankEntities(value) {
  return String(value).replace(/&(#\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, name) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X'
        ? parseInt(name.slice(2), 16)
        : parseInt(name.slice(1), 10);
      if (Number.isFinite(code) && code >= 32 && code <= 0x10ffff) return String.fromCodePoint(code);
      return match;
    }
    const key = name.toLowerCase();
    return Object.prototype.hasOwnProperty.call(BANK_ENTITY_DECODE, key)
      ? BANK_ENTITY_DECODE[key]
      : match;
  });
}

/**
 * 剥离旧版标签：<br> 系列映射为换行；表格/块级边界映射为换行或空格；
 * 其余一切标签（含恶意标签）整段移除，仅保留其内文本。
 */
function stripBankMarkup(value) {
  return String(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(td|th|tr|div|p|li|h[1-6])\s*>/gi, '\n')
    .replace(/<(td|th|tr|div|p|li|h[1-6]|table|thead|tbody|ul|ol|sup|sub|img|span|strong|em|b|i|a|hr|blockquote|code|pre)[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '');
}

/** 题库字段 → 纯文本（供 textContent 挂载；null/undefined → 空串）。 */
function bankText(value) {
  if (value === null || value === undefined) return '';
  return decodeBankEntities(stripBankMarkup(value));
}

/**
 * 题库字段 → 安全 innerHTML 文本上下文：归一化 → 转义 → 换行转固定 <br>。
 * 除 <br> 外不输出任何题库来源标签。
 */
function bankHtml(value) {
  return nl2brEsc(bankText(value));
}

const escape = { escapeHtml, escapeAttr, nl2brEsc, asText, bankText, bankHtml, decodeBankEntities, stripBankMarkup };

// 浏览器全局挂载；Node 导出供测试。
if (typeof window !== 'undefined') window.CQ_ESCAPE = escape;
if (typeof module !== 'undefined' && module.exports) module.exports = escape;
