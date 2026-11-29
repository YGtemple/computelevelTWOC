'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { escapeHtml, escapeAttr, nl2brEsc } = require('../src/js/escape');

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
