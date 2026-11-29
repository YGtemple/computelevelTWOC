'use strict';
/**
 * jsdom 应用装配助手：从 src/index.html + src/js 装配一个可驱动的 DOM 应用实例。
 * 数据直接内联到 window.CQ_DATA（等价单文件构建），不依赖网络/静态服务。
 */
const fs = require('fs');
const path = require('path');
function optionalRequire(name, fallbackPath) {
  try { return require(name); } catch { return require(fallbackPath); }
}
const { JSDOM } = optionalRequire('jsdom', '/opt/runtime/nodejs/node_modules/jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');

const SCRIPT_ORDER = [
  'js/constants.js', 'js/escape.js', 'js/bank.js', 'js/store.js',
  'js/loader.js',
  'js/ui/core.js', 'js/ui/markdown.js', 'js/ui/home.js', 'js/ui/lists.js',
  'js/ui/search.js', 'js/ui/detail.js', 'js/ui/quiz.js', 'js/ui/mine.js',
  'js/ui/mock.js', 'js/ui/feedback.js', 'js/ui.js', 'js/app.js',
];

function loadDataBag() {
  const bag = {};
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      const key = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(full, key);
      else if (e.name.endsWith('.json')) bag[key.replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(full, 'utf8'));
    }
  };
  walk(path.join(SRC, 'data'), '');
  return bag;
}

function stripExternalScripts(html) {
  return html.replace(/<script src="[^"]+"><\/script>/g, '');
}

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

async function mountApp() {
  const html = stripExternalScripts(fs.readFileSync(path.join(SRC, 'index.html'), 'utf8'));
  const dom = new JSDOM(html, {
    url: 'http://localhost/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(win) {
      win.alert = () => {};
      win.confirm = () => true;
      // jsdom 未实现 prompt/clipboard：显式打桩，消除非致命 "Not implemented" 告警；
      // 复制回退与题号跳转的测试断言不依赖这些返回值。
      win.prompt = () => null;
      win.scrollTo = () => {};
      win.scrollY = 0;
      win.requestIdleCallback = (cb) => setTimeout(cb, 0);
      win.URL.createObjectURL = () => 'blob:mock-object-url';
      win.URL.revokeObjectURL = () => {};
      if (!win.navigator.clipboard) {
        Object.defineProperty(win.navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no clipboard')) } });
      }
    },
  });
  const win = dom.window;
  const doc = win.document;
  win.CQ_DATA = loadDataBag();

  for (const rel of SCRIPT_ORDER) {
    const code = fs.readFileSync(path.join(SRC, rel), 'utf8');
    win.eval(code);
  }

  // 等待首屏渲染完成（manifest 注册 + 首页统计填充）
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (doc.getElementById('sbTotal') && doc.getElementById('sbTotal').textContent !== '–') break;
    await delay(20);
  }

  return {
    dom, win, doc,
    bank: win.CQ_BANK,
    storeFactory: win.CQ_STORE_FACTORY,
    data: win.CQ_DATA,
    localStorage: win.localStorage,
  };
}

/** 点击事件委托：合成一次完整 click。 */
function clickEl(win, el) {
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
}

function setInputValue(win, input, value) {
  input.value = value;
  input.dispatchEvent(new win.Event('input', { bubbles: true }));
  input.dispatchEvent(new win.Event('focus', { bubbles: true }));
}

module.exports = { mountApp, clickEl, setInputValue, delay, ROOT };
