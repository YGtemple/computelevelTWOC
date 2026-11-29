/**
 * ui/core.js — 视图层共享基座：状态、DOM  helpers、分页框架、路由与共享卡片。
 *
 * 本模块不包含具体页面渲染规则；各视图模块通过 attach(scope) 把方法挂到 scope.api。
 * 依赖注入：bank / store / loader / C / esc / doc / win，与原单体 ui.js 保持一致。
 */
'use strict';

(function (global) {
  function createScope(deps) {
    const { bank, store, loader, C, esc, doc, win } = deps;
    const E = esc.escapeHtml;
    const EA = esc.escapeAttr;
    const NL = esc.nl2brEsc;
    const BT = esc.bankText;
    const BH = esc.bankHtml;

    const state = {
      currentPage: 'home',
      pageHistory: [],
      scrollPositions: {},
      quizMode: 'sequential',
      quizList: [],
      quizIndex: 0,
      currentPaper: null,
      currentBig: null,
      currentKnowledge: null,
      bookType: 'wrong',
      homeCat: 'all',
      homeMode: 'all',
      homeDedup: true,            // 选择题默认去重视图（原始台账保留）
      bigView: 'answered',        // 大题默认「有参考答案」分区；'self' 为仅自评分区
      specialCat: 'all',
      bigFilterCat: 'all',
      bigFilterType: 'all',
      paperFilterCat: 'all',
      knowledgeCat: 'all',
      selectedExamCat: 'all',
      guideTab: 'c',
      lastPositions: {},
      recentQuestionIds: [],
      qlPage: 0,
      startTime: null,
      specialKeyword: '',
      paperKeyword: '',
      bigKeyword: '',
      knowledgeKeyword: '',
      searchKeyword: '',
      collapsedSections: {},
      todayDate: new Date().toDateString(),
      todayCount: 0,
      knowledgeFontSize: 13,
      listPage: { big: 0, papers: 0, book: 0, special: 0, knowledge: 0 },
      pageSize: { big: 20, papers: 12, book: 20, special: 18, knowledge: 15 },
      feedbackContext: null,
      feedbackIssue: '答案存疑',
      mockExam: { active: false, startTime: 0, totalChoice: 0, totalBig: 0, choiceQuestions: [], bigQuestions: [], section: 'choice', bigIndex: 0 },
      examTimerInterval: null,
      examShowAnswers: {},
    };

    const $ = (id) => doc.getElementById(id);
    const catName = (cat) => C.CAT_MAP[cat] || cat || '其他';
    const typeName = (t) => C.BIG_TYPE_MAP[t] || '操作题';
    const tagName = (t) => C.TAG_NAMES[t] || t;

    function records() { return store.state.answered; }
    function recordOf(id) { return records()[String(id)]; }
    function isFav(id) { return store.isFavorite(id); }
    function isWrong(id) { return store.isWrong(id); }

    function emptyState(icon, text) {
      return `<div class="empty-state"><div class="e-icon">${E(icon)}</div><div class="e-text">${E(text)}</div></div>`;
    }

    function escapeAttrList(arr) { return (arr || []).map(EA).join('、'); }

    // ---------- 长列表分页 ----------
    function pageSlice(list, key) {
      const size = state.pageSize[key];
      const page = Math.max(0, state.listPage[key] || 0);
      const start = page * size;
      return {
        items: list.slice(start, start + size),
        page, size, total: list.length,
        pages: Math.max(1, Math.ceil(list.length / size)),
      };
    }

    function pagerHtml(key, total, page, pages) {
      if (total <= state.pageSize[key]) return '';
      const prev = page > 0
        ? `<button type="button" class="pager-btn" data-action="goPage" data-list="${EA(key)}" data-page="${page - 1}">上一页</button>`
        : '<button type="button" class="pager-btn" disabled>上一页</button>';
      const next = page < pages - 1
        ? `<button type="button" class="pager-btn" data-action="goPage" data-list="${EA(key)}" data-page="${page + 1}">下一页</button>`
        : '<button type="button" class="pager-btn" disabled>下一页</button>';
      return `<div class="list-pager">${prev}<span class="pager-info">第 ${page + 1} / ${pages} 页 · 共 ${total} 条</span>${next}</div>`;
    }

    const LIST_RENDERERS = {};

    function goPage(list, page) {
      state.listPage[list] = Number(page) || 0;
      if (LIST_RENDERERS[list]) LIST_RENDERERS[list]();
    }

    function resetPage(list) { state.listPage[list] = 0; }

    // ---------- 路由 ----------
    const PAGE_TITLES = {
      home: '计算机等级考试刷题题库', knowledge: '知识库', mine: '我的',
      quiz: '刷题练习', papers: '套题真题', paperDetail: '套题详情',
      big: '大题真题', bigDetail: '大题详情', knowledgeDetail: '知识点',
      book: '我的题库', special: '专项刷题', analysis: '考试结果',
    };
    const BACK_PAGES = ['quiz', 'paperDetail', 'bigDetail', 'knowledgeDetail', 'book', 'papers', 'big', 'special', 'analysis'];
    const NAV_MAP = { home: 0, knowledge: 1, mine: 2 };

    function renderForPage(page) {
      const api = scope.api;
      if (page === 'home') api.renderHome();
      else if (page === 'knowledge') loader.ensureKnowledge().then(api.renderKnowledge).catch(showLoadError);
      else if (page === 'mine') api.renderMine();
      else if (page === 'papers') loader.ensurePapers().then(api.renderPapers).catch(showLoadError);
      else if (page === 'big') loader.ensureBig().then(api.renderBig).catch(showLoadError);
      else if (page === 'book') api.renderBook();
      else if (page === 'special') api.renderSpecial();
    }

    function showLoadError(err) {
      console.error('数据加载失败', err);
      const main = $('mainContent');
      if (main) main.insertAdjacentHTML('beforeend',
        `<div class="app-error" role="alert">数据加载失败：${E(err && err.message || err)}，请返回重试。</div>`);
    }

    function switchPage(page, pushHistory = true) {
      if (pushHistory && state.currentPage !== page) state.pageHistory.push(state.currentPage);
      state.scrollPositions[state.currentPage] = win.scrollY;
      state.currentPage = page;

      doc.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
      const pageEl = $('page-' + page);
      if (pageEl) pageEl.classList.add('active');

      doc.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
      if (NAV_MAP[page] !== undefined) doc.querySelectorAll('.nav-item')[NAV_MAP[page]].classList.add('active');

      const backBtn = $('backBtn');
      if (backBtn) backBtn.classList.toggle('is-hidden', !BACK_PAGES.includes(page));
      $('headerTitle').textContent = PAGE_TITLES[page] || PAGE_TITLES.home;

      renderForPage(page);

      const saved = state.scrollPositions[page];
      if (saved && saved > 0) requestAnimationFrame(() => win.scrollTo(0, saved));
      else win.scrollTo(0, 0);
    }

    function goBack() {
      if (state.pageHistory.length) switchPage(state.pageHistory.pop(), false);
      else switchPage('home', false);
    }

    // ---------- 共享大题卡片 ----------
    function bigHasAnswer(b) { return bank.bigAnswered ? bank.bigAnswered(b) : !!(b.answer || b.answer_code); }

    function bigTypeLabel(b) {
      let type = typeName(b.type || b.qtype);
      if (['ms', 'ms1', 'ms2', 'wps', 'wps1'].includes(b.cat)) type = '操作题';
      return type;
    }

    function bigCard(b) {
      const cat = catName(b.cat);
      const type = bigTypeLabel(b);
      const title = b.title || b.question || (cat + ' · ' + type);
      const titlePlain = BT(title);
      const titleShown = titlePlain.length > 40 ? titlePlain.slice(0, 40) + '…' : titlePlain;
      const paper = b.paper ? `<span class="big-paper">${E(b.paper)}</span>` : '';
      const badge = bigHasAnswer(b)
        ? ''
        : '<span class="tag tag-warn" title="本题未收录参考答案与解析，仅可对照题目自评">暂无参考答案</span>';
      return `<div class="big-item" role="button" tabindex="0" data-action="openBig" data-id="${EA(b.id)}">
        <div class="big-title">${BH(titleShown)}</div>
        <div class="big-meta">
          <span class="tag tag-${EA(b.cat)}">${E(cat)}</span>
          <span class="tag tag-${EA(b.type || b.qtype)}">${E(type)}</span>${badge}${paper}
        </div>
      </div>`;
    }

    /** 进度宽度分桶（5% 一档），返回受控类名；不写内联 style，适配严格 style-src。 */
    function progressPctClass(pct) {
      const n = Math.max(0, Math.min(100, Number(pct) || 0));
      return 'pct-' + (Math.round(n / 5) * 5);
    }

    /** 进度条宽度由受控分桶类决定，不再经 CSSOM 写内联样式。 */
    function applyProgressBars(root) {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll('[data-progress]').forEach(el => {
        el.classList.remove(...el.classList.values().filter(c => /^pct-\d+$/.test(c)));
        el.classList.add(progressPctClass(el.dataset.progress));
      });
    }

    /** 侧边条颜色由受控 accent 枚举类决定，不再经 CSSOM 写内联样式。 */
    function paintAccents(root) {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll('[data-accent-index]').forEach(el => {
        el.classList.remove(...el.classList.values().filter(c => /^accent-\d+$/.test(c)));
        const i = Number(el.dataset.accentIndex) || 0;
        el.classList.add('accent-' + (i % 6));
      });
    }

    const scope = {
      deps, bank, store, loader, C, esc, doc, win, state, E, EA, NL, BT, BH,
      get currentPage() { return state.currentPage; },
      $, catName, typeName, tagName,
      records, recordOf, isFav, isWrong,
      emptyState, escapeAttrList,
      pageSlice, pagerHtml, goPage, resetPage, LIST_RENDERERS,
      switchPage, goBack, showLoadError,
      bigCard, bigHasAnswer, bigTypeLabel, applyProgressBars, paintAccents, progressPctClass,
      api: {},
    };
    scope.api.state = state;
    scope.api.switchPage = scope.switchPage;
    scope.api.goBack = scope.goBack;
    scope.api.goPage = scope.goPage;
    scope.api.showLoadError = scope.showLoadError;
    return scope;
  }

  global.CQ_UI_CORE = { createScope };
})(window);
