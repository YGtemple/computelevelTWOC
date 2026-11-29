/**
 * ui/lists.js — 列表视图：专项、知识点、套卷、大题（有答案 / 仅自评分层）、错题本与收藏本。
 */
'use strict';

(function (global) {
  const SUBJECT_OPTIONS = [
    { key: 'all', name: '全部' }, { key: 'c', name: 'C语言' }, { key: 'public', name: '公共基础' },
    { key: 'ms1', name: '二级MS' }, { key: 'wps1', name: '二级WPS' }, { key: 'ms2', name: '二级MS' },
    { key: 'java', name: '二级Java' }, { key: 'python', name: '二级Python' },
    { key: 'network', name: '三级网络' }, { key: 'linux', name: '三级Linux' },
  ];
  const KNOW_OPTIONS = [
    { key: 'all', name: '全部' }, { key: 'c', name: 'C语言' }, { key: 'public', name: '公共基础' },
    { key: 'ms', name: '二级MS Office' }, { key: 'wps', name: '二级WPS' }, { key: 'linux', name: '三级Linux' },
  ];
  const PAPER_OPTIONS = [
    { key: 'all', name: '全部' }, { key: 'c', name: 'C语言' }, { key: 'wps', name: '二级WPS' },
    { key: 'ms', name: '二级MS Office' }, { key: 'public', name: '公共基础' }, { key: 'linux', name: '三级Linux' },
  ];
  const BIG_CAT_OPTIONS = [
    { key: 'all', name: '全部科目' }, { key: 'c', name: 'C语言' }, { key: 'public', name: '公共基础' },
    { key: 'ms1', name: '二级MS' }, { key: 'wps1', name: '二级WPS' },
  ];
  const BIG_TYPE_OPTIONS = [
    { key: 'all', name: '全部题型' }, { key: 'fill', name: '程序填空' },
    { key: 'modify', name: '程序改错' }, { key: 'design', name: '程序设计' },
  ];

  function attach(scope) {
    const { state, bank, store, loader, $, E, EA, BT, BH, records, recordOf, emptyState,
      pageSlice, pagerHtml, resetPage, LIST_RENDERERS, switchPage, bigCard, paintAccents, api } = scope;

    function buildFilterBar(containerId, options, activeKey, action) {
      const bar = $(containerId);
      if (!bar) return;
      bar.innerHTML = options.map(o =>
        `<button type="button" class="filter-btn ${activeKey === o.key ? 'active' : ''}" data-action="${action}" data-cat="${EA(o.key)}">${E(o.name)}</button>`
      ).join('');
    }

    // ---------- 专项 ----------
    function renderSpecial() {
      let list = bank.allChoice();
      if (state.specialCat !== 'all') list = list.filter(q => q.cat === state.specialCat);
      const tagMap = new Map();
      list.forEach(q => (q.tags || []).forEach(t => {
        if (!tagMap.has(t)) tagMap.set(t, []);
        tagMap.get(t).push(q);
      }));
      let entries = [...tagMap.entries()];
      if (state.specialKeyword) {
        const kw = state.specialKeyword;
        entries = entries.filter(([t]) => scope.tagName(t).toLowerCase().includes(kw));
      }
      entries.sort((a, b) => b[1].length - a[1].length);
      const p = pageSlice(entries, 'special');
      const listHtml = p.items.map(([t, qs], i) => {
        return `<div class="special-item" data-accent-index="${(p.page * p.size + i) % 6}" role="button" tabindex="0" data-action="startSpecial" data-tag="${EA(t)}">
          <div class="s-name">${E(scope.tagName(t))}</div><div class="s-count">${qs.length}题</div>
        </div>`;
      }).join('');
      $('specialList').innerHTML = listHtml
        ? listHtml + pagerHtml('special', entries.length, p.page, p.pages)
        : emptyState('📚', '暂无匹配专项');
      paintAccents($('specialList'));
    }

    function startSpecial(tag) {
      let list = bank.allChoice().filter(q => (q.tags || []).includes(tag));
      if (state.specialCat !== 'all') list = list.filter(q => q.cat === state.specialCat);
      if (!list.length) { scope.deps.win.alert('该专项暂无题目'); return; }
      state.quizMode = 'special';
      state.currentPaper = null;
      state.quizList = api.buildPracticeList(list, 'special');
      state.quizIndex = 0;
      switchPage('quiz');
      api.renderQuestion();
    }

    // ---------- 知识点列表 ----------
    function renderKnowledge() {
      let filtered = bank.registry.knowledge;
      if (state.knowledgeCat !== 'all') filtered = filtered.filter(k => k.cat === state.knowledgeCat);
      if (state.knowledgeKeyword) {
        const kw = state.knowledgeKeyword;
        filtered = filtered.filter(k => [k.name, k.summary, k.content].join(' ').toLowerCase().includes(kw));
      }
      const catIcons = { c: '💻', public: '📊', ms: '📈', wps: '📝', linux: '🐧' };
      const p = pageSlice(filtered, 'knowledge');
      const listHtml = p.items.map(k => {
        const related = bank.allChoice().filter(q => (q.tags || []).includes(k.id)).length;
        return `<div class="knowledge-item" role="button" tabindex="0" data-action="openKnowledge" data-id="${EA(k.id)}">
          <div class="k-icon">${E(k.icon || catIcons[k.cat] || '📖')}</div>
          <div class="k-info">
            <div class="k-name">${E(k.name)}</div>
            <div class="k-desc">${E(k.summary || k.desc || '')}</div>
          </div>
          <div class="k-count">${related}题</div>
        </div>`;
      }).join('');
      $('knowledgeList').innerHTML = listHtml
        ? listHtml + pagerHtml('knowledge', filtered.length, p.page, p.pages)
        : emptyState('📚', '暂无知识点');
    }

    // ---------- 套卷 ----------
    function normalizeGroup(cat) {
      if (['ms1', 'ms2'].includes(cat)) return 'ms';
      if (cat === 'wps1') return 'wps';
      return cat;
    }

    function getPaperCat(p) {
      const counts = {};
      (p.questions || []).forEach(ref => {
        const q = resolveQuestion(ref);
        if (!q) return;
        const g = normalizeGroup(q.cat);
        counts[g] = (counts[g] || 0) + 1;
      });
      let maxCat = 'c', maxCount = 0;
      for (const cat of Object.keys(counts)) {
        if (counts[cat] > maxCount) { maxCount = counts[cat]; maxCat = cat; }
      }
      return maxCat;
    }

    function renderPapers() {
      let filtered = bank.registry.papers;
      if (state.paperFilterCat !== 'all') filtered = filtered.filter(p => getPaperCat(p) === state.paperFilterCat);
      if (state.paperKeyword) filtered = filtered.filter(p => p.name.toLowerCase().includes(state.paperKeyword));
      const p = pageSlice(filtered, 'papers');
      const listHtml = p.items.map(p => {
        const pCat = getPaperCat(p);
        const qs = (p.questions || []).map(resolveQuestion).filter(Boolean);
        const done = qs.filter(q => recordOf(q.id)).length;
        const correct = qs.filter(q => { const r = recordOf(q.id); return r && r.correct; }).length;
        const brush = qs.reduce((s, q) => s + ((recordOf(q.id) && recordOf(q.id).count) || 0), 0);
        const progress = qs.length ? Math.round(done / qs.length * 100) : 0;
        return `<div class="paper-item" role="button" tabindex="0" data-action="openPaper" data-name="${EA(p.name)}">
          <div class="paper-name">${E(p.name)} <span class="tag tag-${EA(pCat)} paper-cat-tag">${E(scope.catName(pCat))}</span></div>
          <div class="paper-meta">
            <span>📝 ${qs.length}题</span><span>✅ 答对${correct}</span> <span>🔄 ${brush}次</span>
            <span>📋 ${(p.big || []).length}大题</span>
          </div>
          <div class="progress-bar"><div class="progress-fill" data-progress="${progress}"></div></div>
        </div>`;
      }).join('');
      $('papersList').innerHTML = listHtml
        ? listHtml + pagerHtml('papers', filtered.length, p.page, p.pages)
        : emptyState('📋', '暂无套题');
      scope.applyProgressBars($('papersList'));
    }

    function resolveQuestion(ref) {
      if (ref && typeof ref === 'object') return ref;
      return bank.findQuestion(ref) || null;
    }

    function resolveBig(ref) {
      if (ref && typeof ref === 'object') return ref;
      return bank.findBig(ref) || null;
    }

    function openPaper(name) {
      const paper = bank.registry.papers.find(p => p.name === name);
      if (!paper) return;
      state.currentPaper = name;
      const qs = (paper.questions || []).map(resolveQuestion).filter(Boolean);
      const bs = (paper.big || []).map(resolveBig).filter(Boolean);
      const qGrid = qs.map((q, i) => {
        const rec = recordOf(q.id);
        const cls = rec ? (rec.correct ? 'q-num-btn done-correct' : 'q-num-btn done-wrong') : 'q-num-btn undone';
        return `<button type="button" class="${cls}" data-action="startPaperQuestion" data-name="${EA(name)}" data-idx="${i}">${i + 1}</button>`;
      }).join('');
      const bigList = bs.map(bigCard).join('');
      const pTotal = qs.length;
      const pDone = qs.filter(q => recordOf(q.id)).length;
      const pCorrect = qs.filter(q => { const r = recordOf(q.id); return r && r.correct; }).length;
      const pRate = pDone > 0 ? Math.round(pCorrect / pDone * 100) : 0;
      $('paperDetailContent').innerHTML = `
        <div class="pd-header"><div class="pd-title">${E(name)}</div></div>
        <div class="paper-legend"><span>⬜ 未做</span><span class="legend-correct">🟩 做对</span><span class="legend-wrong">🟥 做错</span></div>
        <div class="paper-stats-bar">
          <div class="pstat"><div class="pstat-num">${pTotal}</div><div class="pstat-label">总题数</div></div>
          <div class="pstat"><div class="pstat-num green">${pDone}</div><div class="pstat-label">已做</div></div>
          <div class="pstat"><div class="pstat-num orange">${pRate}%</div><div class="pstat-label">正确率</div></div>
        </div>
        <div class="pd-section"><div class="pd-section-title">一、选择题（共${qs.length}题）</div><div class="q-grid">${qGrid}</div></div>
        <div class="pd-section"><div class="pd-section-title">二、大题（共${bs.length}题）</div>${bigList || emptyState('📋', '暂无大题')}</div>`;
      switchPage('paperDetail');
    }

    function startPaperQuestion(paperName, idx) {
      const paper = bank.registry.papers.find(p => p.name === paperName);
      state.quizMode = 'paper';
      state.currentPaper = paperName;
      state.quizList = paper ? (paper.questions || []).map(resolveQuestion).filter(Boolean) : [];
      state.quizIndex = Number(idx) || 0;
      switchPage('quiz');
      api.renderQuestion();
    }

    // ---------- 大题（有答案 / 仅自评分层） ----------
    function bigPool() {
      let filtered = state.bigView === 'answered' ? bank.bigWithAnswer() : bank.bigWithoutAnswer();
      if (state.bigFilterCat !== 'all') filtered = filtered.filter(b => b.cat === state.bigFilterCat);
      if (state.bigFilterType !== 'all') filtered = filtered.filter(b => (b.type || b.qtype) === state.bigFilterType);
      if (state.bigKeyword) {
        const kw = state.bigKeyword;
        filtered = filtered.filter(b => [b.title, b.question].join(' ').toLowerCase().includes(kw));
      }
      return filtered;
    }

    function renderBig() {
      const filtered = bigPool();
      // 分层计数与切换按钮
      const answeredN = bank.bigWithAnswer().length;
      const selfN = bank.bigWithoutAnswer().length;
      const tabs = $('bigViewTabs');
      if (tabs) {
        tabs.innerHTML = `
          <button type="button" class="ms-btn ${state.bigView === 'answered' ? 'active' : ''}" aria-pressed="${state.bigView === 'answered'}" data-action="setBigView" data-view="answered">✅ 有参考答案（${answeredN}）</button>
          <button type="button" class="ms-btn warn ${state.bigView === 'self' ? 'active' : ''}" aria-pressed="${state.bigView === 'self'}" data-action="setBigView" data-view="self">📝 仅自评 · 暂无答案（${selfN}）</button>`;
      }
      const p = pageSlice(filtered, 'big');
      const listHtml = p.items.map(bigCard).join('');
      const note = state.bigView === 'self'
        ? '<div class="bd-note">以下题目未收录参考答案与解析，仅可对照题目自评，不提供自动判分；准确性未经逐题核定。</div>'
        : '';
      $('bigList').innerHTML = (note + listHtml)
        ? (note + (listHtml || emptyState('📋', '暂无大题'))) + pagerHtml('big', filtered.length, p.page, p.pages)
        : emptyState('📋', '暂无大题');
    }

    function setBigView(view) { state.bigView = view; resetPage('big'); renderBig(); }

    // ---------- 错题本 / 收藏本 ----------
    function renderBook() {
      const ids = state.bookType === 'wrong' ? store.state.wrongs : store.state.favorites;
      const list = ids.map(id => bank.findQuestion(id)).filter(Boolean);
      if (!list.length) {
        $('bookList').innerHTML = emptyState(state.bookType === 'wrong' ? '📕' : '⭐',
          state.bookType === 'wrong' ? '暂无错题，继续加油！' : '暂无收藏题目');
        return;
      }
      const p = pageSlice(list, 'book');
      const startNo = p.page * p.size;
      const listHtml = p.items.map((q, i) => {
        const rec = recordOf(q.id);
        const icon = rec ? (rec.correct ? '✅' : '❌') : '⬜';
        const sideClass = state.bookType === 'wrong' ? 'is-wrong' : 'is-fav';
        const plain = BT(q.q);
        const shown = plain.length > 80 ? plain.slice(0, 80) + '…' : plain;
        return `<div class="big-item book-item ${sideClass}" role="button" tabindex="0" data-action="reviewQuestion" data-id="${EA(q.id)}">
          <div class="book-row">
            <div class="big-title book-title">${startNo + i + 1}. ${BH(shown)}</div>
            <span class="book-icon">${icon}</span>
          </div>
          <div class="big-meta">
            <span class="tag tag-${EA(q.cat)}">${E(scope.catName(q.cat))}</span>
            <span class="book-ans">答案：${E(q.ans)}</span>
            ${q.is_star ? '<span class="tag tag-star">⭐精选</span>' : ''}
          </div>
        </div>`;
      }).join('');
      $('bookList').innerHTML = listHtml + pagerHtml('book', list.length, p.page, p.pages);
      paintAccents($('bookList'));
    }

    function showBook(bookType) {
      state.bookType = bookType;
      renderBook();
      switchPage('book');
    }

    // ---------- 筛选 / 搜索 ----------
    function setSpecialCat(cat) { state.specialCat = cat; resetPage('special'); buildFilterBar('specialCatFilter', SUBJECT_OPTIONS, cat, 'setSpecialCat'); renderSpecial(); }
    function filterKnowledge(cat) { state.knowledgeCat = cat; resetPage('knowledge'); buildFilterBar('knowledgeFilter', KNOW_OPTIONS, cat, 'filterKnowledge'); renderKnowledge(); }
    function filterPaper(cat) { state.paperFilterCat = cat; resetPage('papers'); buildFilterBar('paperFilter', PAPER_OPTIONS, cat, 'filterPaper'); renderPapers(); }
    function filterBig(cat) { state.bigFilterCat = cat; resetPage('big'); buildFilterBar('bigFilter', BIG_CAT_OPTIONS, cat, 'filterBig'); renderBig(); }
    function filterBigType(type) { state.bigFilterType = type; resetPage('big'); buildFilterBar('bigTypeFilter', BIG_TYPE_OPTIONS, type, 'filterBigType'); renderBig(); }
    function filterBook(type) {
      state.bookType = type;
      resetPage('book');
      buildFilterBar('bookFilter', [{ key: 'wrong', name: '错题本' }, { key: 'fav', name: '收藏本' }], type, 'filterBook');
      renderBook();
    }

    function searchSpecial(kw) { state.specialKeyword = (kw || '').trim().toLowerCase(); resetPage('special'); renderSpecial(); }
    function searchKnowledge(kw) { state.knowledgeKeyword = (kw || '').trim().toLowerCase(); resetPage('knowledge'); renderKnowledge(); }
    function searchPaper(kw) { state.paperKeyword = (kw || '').trim().toLowerCase(); resetPage('papers'); renderPapers(); }
    function searchBig(kw) { state.bigKeyword = (kw || '').trim().toLowerCase(); resetPage('big'); renderBig(); }

    function renderFilterBars() {
      buildFilterBar('specialCatFilter', SUBJECT_OPTIONS, state.specialCat, 'setSpecialCat');
      buildFilterBar('knowledgeFilter', KNOW_OPTIONS, state.knowledgeCat, 'filterKnowledge');
      buildFilterBar('paperFilter', PAPER_OPTIONS, state.paperFilterCat, 'filterPaper');
      buildFilterBar('bigFilter', BIG_CAT_OPTIONS, state.bigFilterCat, 'filterBig');
      buildFilterBar('bigTypeFilter', BIG_TYPE_OPTIONS, state.bigFilterType, 'filterBigType');
      buildFilterBar('bookFilter', [{ key: 'wrong', name: '错题本' }, { key: 'fav', name: '收藏本' }], state.bookType, 'filterBook');
    }

    LIST_RENDERERS.big = renderBig;
    LIST_RENDERERS.papers = renderPapers;
    LIST_RENDERERS.book = renderBook;
    LIST_RENDERERS.special = renderSpecial;
    LIST_RENDERERS.knowledge = renderKnowledge;

    Object.assign(api, {
      renderSpecial, startSpecial, renderKnowledge,
      renderPapers, openPaper, startPaperQuestion, getPaperCat,
      renderBig, setBigView,
      renderBook, showBook,
      setSpecialCat, filterKnowledge, filterPaper, filterBig, filterBigType, filterBook,
      searchSpecial, searchKnowledge, searchPaper, searchBig, renderFilterBars,
    });
  }

  global.CQ_UI_LISTS = { attach };
})(window);
