/**
 * ui/detail.js — 详情视图：知识点详情（含相关题目、上下篇）、大题详情（参考答案折叠）。
 */
'use strict';

(function (global) {
  function attach(scope) {
    const { state, bank, $, E, EA, BT, BH, switchPage, api } = scope;

    // ---------- 知识点 ----------
    function openKnowledge(id) {
      const k = bank.registry.knowledge.find(x => String(x.id) === String(id));
      if (!k) return;
      state.currentKnowledge = k;
      const contentHtml = api.renderMarkdown(k.content || k.desc || '');
      const tipsHtml = (k.tips || []).map(t => `<div class="tip-card"><div class="tip-icon">💡</div><div class="tip-text">${E(t)}</div></div>`).join('');
      const mistakesHtml = (k.mistakes || []).map(m => `<div class="mistake-card"><div class="mistake-icon">⚠️</div><div class="mistake-text">${E(m)}</div></div>`).join('');
      const related = bank.allChoice().filter(q => (q.tags || []).includes(k.id)).slice(0, 5);
      const relatedHtml = related.map(q => {
        const plain = BT(q.q);
        const shown = plain.length > 60 ? plain.slice(0, 60) + '…' : plain;
        return `<div class="related-q-item" role="button" tabindex="0" data-action="reviewQuestion" data-id="${EA(q.id)}">
        <div class="rq-text">${BH(shown)}</div>
        <div class="rq-meta"><span class="tag tag-${EA(q.cat)}">${E(scope.catName(q.cat))}</span><span class="rq-ans">答案：${E(q.ans)}</span></div>
      </div>`;
      }).join('');

      $('knowledgeDetailContent').innerHTML = `
        <div class="kd-header ${EA(k.cat)}">
          <div class="kd-icon">${E(k.icon || '📖')}</div>
          <div class="kd-title">${E(k.name)}</div>
          <div class="kd-summary">${E(k.summary || k.desc || '')}</div>
        </div>
        <div class="kd-section"><div class="kd-section-title content">📖 知识点详解</div><div class="kd-content">${contentHtml}</div></div>
        ${tipsHtml ? `<div class="kd-section"><div class="kd-section-title tips">💡 应试技巧</div>${tipsHtml}</div>` : ''}
        ${mistakesHtml ? `<div class="kd-section"><div class="kd-section-title mistakes">⚠️ 常见易错点</div>${mistakesHtml}</div>` : ''}
        ${relatedHtml ? `<div class="kd-section"><div class="kd-section-title related">📝 相关题目 (${related.length}题)</div>${relatedHtml}</div>` : ''}
        <div class="kd-nav-row">
          <button type="button" class="kd-nav-btn" data-action="prevKnowledge">← 上一知识点</button>
          <button type="button" class="kd-nav-btn" data-action="nextKnowledge">下一知识点 →</button>
        </div>`;
      switchPage('knowledgeDetail');
    }

    function adjacentKnowledge(dir) {
      if (!state.currentKnowledge) return;
      const list = state.knowledgeCat === 'all' ? bank.registry.knowledge : bank.registry.knowledge.filter(x => x.cat === state.knowledgeCat);
      const idx = list.findIndex(x => x.id === state.currentKnowledge.id);
      const next = list[idx + dir];
      if (next) openKnowledge(next.id);
    }
    function prevKnowledge() { adjacentKnowledge(-1); }
    function nextKnowledge() { adjacentKnowledge(1); }

    // ---------- 大题 ----------
    function openBig(id) {
      const b = bank.findBig(id);
      if (!b) { scope.showLoadError(new Error('大题不存在或已被移除')); return; }
      state.currentBig = b;
      const cat = scope.catName(b.cat);
      const type = scope.bigTypeLabel(b);
      const title = b.title || b.question || cat + ' · ' + type;
      const titlePlain = BT(title);
      const question = b.question || b.title || '';
      const answer = b.answer || b.answer_code || '';
      const analysis = b.analysis || '';
      const hasAnswer = !!(answer || analysis);
      $('bigDetailContent').innerHTML = `
        <div class="big-detail-card">
          <div class="bd-meta"><span class="tag tag-${EA(b.cat)}">${E(cat)}</span><span class="tag tag-${EA(b.type || b.qtype)}">${E(type)}</span>${b.paper ? `<span class="big-paper">${E(b.paper)}</span>` : ''}</div>
          <h2 class="bd-title">${BH(titlePlain)}</h2>
          ${b.code ? `<pre class="bd-code"><code>${E(b.code)}</code></pre>` : ''}
          <div class="bd-question">${BH(question)}</div>
          <div class="bd-actions">
            ${hasAnswer ? `<button type="button" class="detail-btn" data-action="toggleBigAnswer" aria-expanded="false">查看参考答案与解析 ▼</button>`
              : '<div class="bd-note">本题未收录参考答案与解析，<strong>仅可对照题目自评，不提供自动判分</strong>；题目与答案准确性均未经逐题核定，请以官方材料为准。</div>'}
          </div>
          <div class="bd-answer is-hidden" data-answer-box>
            ${answer ? `<div class="as-row"><span class="label">参考答案：</span><span class="ans-correct">${BH(answer)}</span></div>` : ''}
            ${analysis ? `<div class="exp-text">${BH(analysis)}</div>` : ''}
          </div>
          <div class="bd-actions bd-actions-gap">
            <button type="button" class="detail-btn" data-action="openFeedback" data-id="${EA(b.id)}" data-kind="big">⚠️ 反馈此题 / 申请更正</button>
          </div>
        </div>`;
      switchPage('bigDetail');
    }

    function toggleBigAnswer() {
      const box = $('bigDetailContent').querySelector('[data-answer-box]');
      const btn = $('bigDetailContent').querySelector('[data-action="toggleBigAnswer"]');
      if (!box) return;
      const hidden = box.classList.contains('is-hidden');
      box.classList.toggle('is-hidden', !hidden);
      if (btn) {
        btn.textContent = hidden ? '收起参考答案与解析 ▲' : '查看参考答案与解析 ▼';
        btn.setAttribute('aria-expanded', String(hidden));
      }
    }

    Object.assign(api, { openKnowledge, prevKnowledge, nextKnowledge, openBig, toggleBigAnswer });
  }

  global.CQ_UI_DETAIL = { attach };
})(window);
