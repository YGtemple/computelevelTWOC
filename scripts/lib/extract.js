/**
 * extract.js — 从单文件 HTML 中安全提取内联 JS 数组常量的共享状态机。
 *
 * 背景：题库以 `const QUESTIONS = [ ... ]` 形式内联在 HTML 里，题干大量嵌套
 * 引号（fopen("a.txt","w")、"C0LANG" 等），正则截取会被题干引号干扰，
 * 因此逐字符扫描并跟踪「字符串内 / 转义中 / 嵌套深度」三种状态。
 *
 * 本模块同时被：基线测量脚本、题库校验脚本、构建拆包脚本复用，避免四份复制。
 *
 * 用法（Node）：
 *   const { extractArray, extractAll } = require('./lib/extract');
 *   const questions = extractArray(html, 'QUESTIONS');
 */
'use strict';

/**
 * 在 html 中定位 `const <name> = [ ... ]`，返回解析后的数组。
 * @param {string} html  完整 HTML/JS 文本
 * @param {string} name 常量名（QUESTIONS / BIG_QUESTIONS / KNOWLEDGE / PAPERS / TAG_COUNT）
 * @returns {Array}
 * @throws {Error} 数组未找到或 JSON 解析失败时抛出，错误信息含常量名
 */
function extractArray(html, name) {
  const marker = 'const ' + name + ' = ';
  const start = html.indexOf(marker);
  if (start === -1) throw new Error('marker not found: ' + name);
  const arrStart = start + marker.length;

  let i = arrStart;
  let depth = 0;
  let quote = null;
  let escaped = false;

  for (; i < html.length; i++) {
    const ch = html[i];

    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === '"') {
      quote = '"';
      continue;
    }
    // 题干中可能出现单引号包裹的字符串字面量，同样纳入字符串状态跟踪
    if (ch === "'") {
      quote = "'";
      continue;
    }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) {
        const slice = html.slice(arrStart, i + 1);
        try {
          return JSON.parse(slice);
        } catch (e) {
          throw new Error('JSON parse failed for ' + name + ': ' + e.message);
        }
      }
    }
  }
  throw new Error('array not closed: ' + name);
}

/**
 * 批量提取多个常量。
 * @param {string} html
 * @param {string[]} names
 * @returns {Record<string, Array>}
 */
function extractAll(html, names) {
  const out = {};
  for (const n of names) out[n] = extractArray(html, n);
  return out;
}

module.exports = { extractArray, extractAll };
