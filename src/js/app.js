/**
 * app.js — 应用装配、事件委托与启动引导。
 *
 * 模块分工：constants/escape/bank/store/loader 为纯逻辑与数据层，ui 为视图层，
 * 本文件只做依赖注入、事件绑定与启动顺序，不包含渲染规则。
 */
'use strict';

(function () {
  const C = window.CQ_CONST;
  const esc = window.CQ_ESCAPE;
  const bank = window.CQ_BANK;
  const loader = window.CQ_LOADER.createLoader(bank);

  const storageAdapter = {
    getItem: (k) => { try { return window.localStorage.getItem(k); } catch { return null; } },
    setItem: (k, v) => { try { window.localStorage.setItem(k, v); } catch { /* 配额异常由 store 记录 */ } },
    removeItem: (k) => { try { window.localStorage.removeItem(k); } catch { /* noop */ } },
  };
  const realStore = window.CQ_STORE_FACTORY(storageAdapter);

  const ui = window.CQ_UI.createUI({
    bank, store: realStore, loader, C, esc, doc: document, win: window,
  });

  // ---------- 动作分发 ----------
  function dispatch(action, el, evt) {
    const d = el.dataset || {};
    const fn = ui[action];
    if (typeof fn !== 'function') return;
    switch (action) {
      case 'switchPage': fn(d.page); break;
      case 'setHomeCat': case 'setSpecialCat': case 'filterKnowledge': case 'filterPaper':
      case 'filterBig': case 'filterBigType': case 'selectExamCat': case 'switchGuideTab':
        fn(d.cat); break;
      case 'setHomeMode': fn(d.mode); break;
      case 'setBigView': fn(d.view); break;
      case 'startSpecial': fn(d.tag); break;
      case 'openKnowledge': case 'openBig': case 'reviewQuestion': fn(d.id); break;
      case 'openFeedback': fn({ id: d.id || null, kind: d.kind || null }); break;
      case 'setFeedbackIssue': fn(d.issue); break;
      case 'goPage': fn(d.list, d.page); break;
      case 'openPaper': fn(d.name); break;
      case 'startPaperQuestion': fn(d.name, Number(d.idx)); break;
      case 'startQuiz': fn(d.mode); break;
      case 'selectOption': fn(Number(d.idx)); break;
      case 'qlGoto': fn(Number(d.idx)); break;
      case 'showBook': fn(d.book); break;
      case 'toggleSection': fn(d.section); break;
      default: fn();
    }
    if (evt && (action === 'switchPage' || action.startsWith('open') || action === 'reviewQuestion')) {
      evt.stopPropagation();
    }
  }

  document.addEventListener('click', (evt) => {
    const el = evt.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    dispatch(action, el, evt);
  });

  document.addEventListener('input', (evt) => {
    const el = evt.target.closest('[data-action]');
    if (!el) return;
    const action = (el.dataset.action === 'searchInput2' || el.dataset.action === 'searchInput') ? 'handleSearch' : el.dataset.action;
    const fn = ui[action];
    if (typeof fn === 'function') fn(el.value);
  });

  document.addEventListener('focus', (evt) => {
    const el = evt.target.closest('[data-action]');
    if (el && ['handleSearch', 'searchInput2', 'searchInput'].includes(el.dataset.action)) {
      ui.openSearchResults();
    }
  }, true);

  // 可访问性：role="button" 的非原生元素支持 Enter / Space 激活（A11Y-1）。
  document.addEventListener('keydown', (evt) => {
    if (evt.key !== 'Enter' && evt.key !== ' ') return;
    const el = evt.target.closest('[role="button"][tabindex="0"]');
    if (!el || el.tagName === 'BUTTON') return; // 原生按钮由浏览器默认激活
    evt.preventDefault();
    el.click();
  });

  document.addEventListener('keydown', (evt) => {
    if (ui.state.currentPage !== 'quiz') return;
    const tag = evt.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const key = evt.key.toLowerCase();
    if (['a', 'b', 'c', 'd'].includes(key)) ui.selectOption(key.charCodeAt(0) - 97);
    else if (key === 'arrowleft') ui.prevQuestion();
    else if (key === 'arrowright') ui.nextQuestion();
    else if (key === 'f') ui.toggleFav();
    else if (key === 'w') ui.toggleWrong();
    else if (key === 'e') ui.toggleDetail();
    else if (key === 'l') ui.toggleQuestionList();
  });

  // ---------- 启动 ----------
  function boot() {
    realStore.load();
    window.addEventListener('error', (evt) => {
      const box = document.getElementById('appError');
      if (box) {
        box.classList.remove('is-hidden');
        box.textContent = '页面脚本异常：' + (evt.message || '未知错误');
      }
    });

    loader.init()
      .then((manifest) => {
        ui.renderFilterBars();
        ui.renderHome();
        // 首屏完成后空闲预载选择题块；不阻塞首屏，到达对应页面时也会按需加载
        const preload = () => {
          const cats = manifest ? manifest.subjects.map(s => s.key) : [];
          return realStore && loader.ensureChoices(cats).then(() => ui.renderHome()).catch(() => {});
        };
        if (window.requestIdleCallback) window.requestIdleCallback(preload, { timeout: 2000 });
        else setTimeout(preload, 800);
      })
      .catch((err) => {
        console.error('启动失败', err);
        const box = document.getElementById('appError');
        if (box) { box.classList.remove('is-hidden'); box.textContent = '题库加载失败：' + (err && err.message || err); }
      });
  }

  // Service Worker：仅在 HTTP(S) 分块产物模式注册；file:// 与单文件内联包不注册
  function registerSW() {
    if (window.CQ_DATA) return;
    if (!('serviceWorker' in window.navigator)) return;
    if (!window.location.protocol.startsWith('http')) return;
    window.addEventListener('load', () => {
      window.navigator.serviceWorker.register('sw.js').catch(() => { /* 离线缓存不可用时不影响主流程 */ });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { boot(); registerSW(); });
  else { boot(); registerSW(); }
})();
