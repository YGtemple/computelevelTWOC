/**
 * ui/search.js — 全局搜索：选择题 / 大题 / 知识点分组结果与结果面板开关。
 */
'use strict';

(function (global) {
  function attach(scope) {
    const { state, bank, $, E, EA, BH, recordOf, api } = scope;

    function openSearchResults() {
      const box = $('searchResults');
      if (box) box.classList.remove('is-hidden');
    }

    function hideSearchResults() {
      const box = $('searchResults');
      if (box) box.classList.add('is-hidden');
    }

    function statusTag(id) {
      const r = recordOf(id);
      if (!r) return '<span class="search-result-undone">未做</span>';
      return r.correct ? '<span class="search-result-done">✓ 已做对</span>' : '<span class="search-result-wrong">✗ 已做错</span>';
    }

    function resultItem(kind, id, title, cat, ans) {
      const action = kind === 'choice' ? 'reviewQuestion' : kind === 'big' ? 'openBig' : 'openKnowledge';
      const meta = ans ? `<span class="rq-ans">答案：${BH(ans)}</span>` : '';
      return `<div class="search-result-item" role="button" tabindex="0" data-action="${action}" data-id="${EA(id)}">
        <div class="rq-text">${BH(title)}</div>
        <div class="rq-meta"><span class="tag tag-${EA(cat)}">${E(scope.catName(cat))}</span>${meta}${statusTag(id)}</div>
      </div>`;
    }

    function renderSearchResults() {
      const kw = state.searchKeyword;
      const list = $('searchResultsList');
      if (!list) return;
      if (!kw) { list.innerHTML = ''; return; }
      const res = bank.search(kw);
      const parts = [];
      res.choice.slice(0, 20).forEach(q => parts.push(resultItem('choice', q.id, q.q, q.cat, q.ans)));
      res.big.slice(0, 10).forEach(b => parts.push(resultItem('big', b.id, b.title || b.question, b.cat, b.answer || b.answer_code || '')));
      res.knowledge.slice(0, 10).forEach(k => parts.push(resultItem('knowledge', k.id, k.name, k.cat, '')));
      list.innerHTML = parts.length
        ? parts.join('')
        : '<div class="search-empty">🔍 未找到匹配的题目<br><span class="search-empty-sub">试试其他关键词，如：指针、数组、数据库</span></div>';
    }

    function handleSearch(value) {
      state.searchKeyword = (value || '').trim();
      openSearchResults();
      renderSearchResults();
    }

    Object.assign(api, { handleSearch, openSearchResults, hideSearchResults, renderSearchResults });
  }

  global.CQ_UI_SEARCH = { attach };
})(window);
