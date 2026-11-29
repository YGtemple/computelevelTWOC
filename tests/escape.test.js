'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { escapeHtml, escapeAttr, nl2brEsc, bankText, bankHtml } = require('../src/js/escape');

test('HTML 上下文转义：脚本标签与特殊字符不保留原样', () => {
  const raw = '<script>alert(1)</script><img src=x onerror=alert(1)>';
  const out = escapeHtml(raw);
  assert.ok(!out.includes('<script>'));
  assert.ok(!out.includes('<img'));
  assert.ok(out.includes('&lt;script&gt;'));
  assert.ok(out.includes('&lt;img'));
});

test('属性上下文转义：双引号/单引号闭合被中和', () => {
  const raw = '" onmouseover="alert(1)\' style=\'x';
  const out = escapeAttr(raw);
  assert.ok(!out.includes('" onmouseover='));
  assert.ok(out.includes('&quot;'));
  assert.ok(out.includes('&#39;'));
});

test('nl2brEsc：先转义再换行，HTML 标签仍被中和', () => {
  const raw = '第一行\n<script>x</script>\n第三行';
  const out = nl2brEsc(raw);
  assert.ok(out.includes('<br>'));
  assert.ok(!out.includes('<script>'));
  assert.ok(out.includes('&lt;script&gt;'));
});

test('空值与非字符串输入安全回退为空串', () => {
  assert.strictEqual(escapeHtml(null), '');
  assert.strictEqual(escapeHtml(undefined), '');
  assert.strictEqual(escapeAttr(null), '');
  assert.strictEqual(nl2brEsc(undefined), '');
  assert.strictEqual(escapeHtml(123), '123');
});

test('反引号在文本上下文被转义，避免模板注入', () => {
  assert.ok(escapeHtml('`alert(1)`').includes('&#96;'));
});

// ---------- 题库旧片段归一化（bankText / bankHtml） ----------

test('bankHtml：&nbsp;/&emsp; 解码为空格，不再出现字面实体或二次编码', () => {
  const out = bankHtml('（&nbsp;&nbsp;）int&nbsp;x&nbsp;=&nbsp;3');
  assert.ok(!out.includes('&nbsp;'));
  assert.ok(!out.includes('&amp;nbsp;'));
  assert.ok(!out.includes('&emsp;'));
  assert.ok(out.includes('\u00A0'), 'nbsp 解码为不换行空格 U+00A0');
});

test('bankHtml：旧 <br>/<br/> 转为固定 <br>，不残留字面 br 源码', () => {
  const out = bankHtml('第一行<br>第二行<br/>第三行');
  assert.strictEqual(out.split('<br>').length - 1, 2);
  assert.ok(!out.includes('&lt;br&gt;'));
  assert.ok(!out.includes('&lt;br/&gt;'));
});

test('bankText：白名单实体解码为对应纯文本，供 textContent 挂载', () => {
  assert.strictEqual(bankText('#include &lt;stdio.h>'), '#include <stdio.h>');
  assert.strictEqual(bankText('a &gt; b'), 'a > b');
  assert.strictEqual(bankText('&amp;'), '&');
});

test('bankHtml：解码后的尖括号仍被转义，不形成裸标签，且不二次编码 &lt;', () => {
  const out = bankHtml('#include &lt;stdio.h>');
  assert.ok(out.includes('&lt;stdio.h&gt;'));
  assert.ok(!out.includes('&amp;lt;'));
});

test('未知实体（代码取地址 &a;）保留为文本，& 被安全转义', () => {
  const out = bankHtml('p = &a; 且 a && b');
  assert.ok(out.includes('&amp;a;'));
  assert.ok(out.includes('&amp;&amp;'));
  assert.ok(!out.includes('&a;'));
});

test('bankHtml：脚本/图片/事件处理器标签被剥离，不残留可执行节点', () => {
  const out = bankHtml('<script>alert(1)</script><img src=x onerror=alert(1)><svg/onload=alert(1)>');
  assert.ok(!/<script/i.test(out));
  assert.ok(!/<img/i.test(out));
  assert.ok(!/<svg/i.test(out));
  assert.ok(!/onerror|onload|javascript:/i.test(out));
});

test('bankHtml：除固定 <br> 外不输出任何题库来源标签，标签内文本保留', () => {
  const out = bankHtml('<b>粗体</b><div class="x">段落</div><table><tr><td>单元格</td></tr></table>');
  const tags = out.replace(/<br>/g, '').match(/<[^>]+>/g) || [];
  assert.deepStrictEqual(tags, []);
  assert.ok(out.includes('粗体') && out.includes('段落') && out.includes('单元格'));
});

test('bankText/bankHtml：空值与非字符串输入安全回退为空串', () => {
  assert.strictEqual(bankText(null), '');
  assert.strictEqual(bankText(undefined), '');
  assert.strictEqual(bankHtml(null), '');
  assert.strictEqual(bankHtml(123), escapeHtml('123'));
});
