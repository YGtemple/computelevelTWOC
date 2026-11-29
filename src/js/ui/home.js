/**
 * ui/home.js — 主页视图：统计、科目筛选、来源披露、专项/套题/大题预览与去重视图开关。
 */
'use strict';

(function (global) {
  function attach(scope) {
    const { state, bank, store, loader, C, $, E, EA, NL, records, recordOf, emptyState, paintAccents, progressPctClass, api } = scope;

    /** 选择题列表：默认按签名去重；原始题库与重复台账保留在注册表，不删题。 */
    function choicePool() {
      let list = state.homeDedup ? bank.deduplicatedChoice() : bank.allChoice();
      if (state.homeCat !== 'all') list = list.filter(q => q.cat === state.homeCat);
      if (state.homeMode === 'star') list = list.filter(q => !!q.is_star);
      return list;
    }

    function renderHome() {
      const manifest = loader.manifest || bank.registry.manifest;
      const total = manifest ? manifest.choiceTotal : bank.allChoice().length;
      const rec = records();
      const done = Object.keys(rec).length;
      const correct = Object.values(rec).filter(r => r.correct).length;
      const rate = done > 0 ? Math.round(correct / done * 100) : 0;

      $('sbTotal').textContent = total;
      $('sbDone').textContent = done;
      $('sbRate').textContent = rate + '%';
      $('sbWrong').textContent = store.state.wrongs.length;
      $('progressCount').textContent = `${done} / ${total} 题`;
      $('progressRemain').textContent = `剩余 ${Math.max(total - done, 0)} 题`;
      $('progressPercent').textContent = total > 0 ? Math.round(done / total * 100) + '%' : '0%';
      const fill = $('progressFill');
      if (fill) {
        fill.classList.remove(...fill.classList.values().filter(c => /^pct-\d+$/.test(c)));
        fill.classList.add(progressPctClass(total > 0 ? Math.round(done / total * 100) : 0));
      }
      $('todayCount').textContent = store.state.todayCount || 0;
      $('streakDays').textContent = store.state.streakDays || 0;

      renderHomeCatFilter(manifest);
      $('allCount').textContent = total;
      $('starCount').textContent = bank.allChoice().filter(q => !!q.is_star).length;
      const dedupBtn = $('dedupToggle');
      if (dedupBtn) {
        dedupBtn.classList.toggle('active', state.homeDedup);
        dedupBtn.setAttribute('aria-pressed', String(state.homeDedup));
      }

      renderSourceNote(manifest);
      renderHomeSpecial();
      // 套题/大题预览按需后台加载，不阻塞首屏；载入后回写预览与来源说明计数
      loader.ensurePapers().then(() => { renderHomePapers(); }).catch(() => {});
      loader.ensureBig().then(() => { renderHomeBig(); renderSourceNote(manifest); }).catch(() => {});
    }

    function renderHomeCatFilter(manifest) {
      const bar = $('homeCatFilter');
      if (!bar) return;
      const subjects = (manifest && manifest.subjects) || [];
      const buttons = [{ key: 'all', name: '全部' }, ...subjects.map(s => ({ key: s.key, name: s.name }))];
      bar.innerHTML = buttons.map(s =>
        `<button type="button" class="filter-btn ${state.homeCat === s.key ? 'active' : ''}" data-action="setHomeCat" data-cat="${EA(s.key)}">${E(s.name)}</button>`
      ).join('');
    }

    function renderSourceNote(manifest) {
      const note = $('sourceNote');
      if (!note) return;
      const choiceTotal = manifest ? manifest.choiceTotal : 0;
      const bigRaw = manifest ? manifest.bigTotal : bank.registry.rawBigCount || 0;
      const bigUsable = bank.registry.big.length;
      const bigAnswered = bank.bigWithAnswer ? bank.bigWithAnswer().length : 0;
      const excluded = (bank.registry.excluded || []).filter(x => x.kind === 'big').length;
      const bigSelfOnly = Math.max(0, bigUsable - bigAnswered);
      const dupGroups = bank.duplicateGroups ? bank.duplicateGroups().length : 0;
      note.innerHTML = `
        <strong>题库口径与可信度分层</strong>
        本应用收录选择题 ${choiceTotal} 道、大题 ${bigRaw} 道（其中 ${excluded} 条空题干已按过滤规则排除，可展示 ${bigUsable} 道），按科目分块加载。题目为整理练习与套题保留件，<strong>不是教育考试院发布的官方完整题库</strong>。
        <div class="cred-tiers">
          <div class="cred-tier cred-unverified"><span class="cred-tag">未逐题核定</span> 选择题 ${choiceTotal} 道与下列 ${bigAnswered} 道有答案大题，其内容与答案<strong>均未逐题核定</strong>，界面与文档不承诺正确率。</div>
          <div class="cred-tier cred-answered"><span class="cred-tag">有参考答案</span> ${bigAnswered} 道大题收录参考答案与解析，可对照练习；正确性同样未经逐题核定。</div>
          <div class="cred-tier cred-self"><span class="cred-tag">仅自评 · 独立资料库</span> ${bigSelfOnly} 道大题缺答案/解析，归入独立「仅自评」资料库，<strong>不进入默认练习与模考组卷</strong>，应用内不自动判分，本轮未补造任何答案或解析。</div>
        </div>
        请以 <a href="https://ncre.neea.edu.cn/html1/report/2412/185-1.htm" target="_blank" rel="noopener noreferrer">考试大纲</a>
        和<a href="https://ncre.neea.edu.cn/html1/category/1507/848-1.htm" target="_blank" rel="noopener noreferrer">官网试题选登</a>为准。${dupGroups ? `另有 ${dupGroups} 组同题同选项同答案的重复签名条目，默认去重视图仅保留每组首条，原始条目保留未删。` : ''}发现题目有误可在「我的 → 问题反馈」中复制反馈内容。`;
    }

    function renderHomeSpecial() {
      const filtered = choicePool();
      const tagMap = new Map();
      filtered.forEach(q => (q.tags || []).forEach(t => {
        if (!tagMap.has(t)) tagMap.set(t, 0);
        tagMap.set(t, tagMap.get(t) + 1);
      }));
      const tags = [...tagMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
      $('homeSpecial').innerHTML = tags.length ? tags.map(([t, count], i) =>
        `<div class="special-item" data-accent-index="${i % 6}" role="button" tabindex="0" data-action="startSpecial" data-tag="${EA(t)}">
          <div class="s-name">${E(scope.tagName(t))}</div><div class="s-count">${count}题</div>
        </div>`).join('') : emptyState('📚', '暂无专项');
      paintAccents($('homeSpecial'));
    }

    function renderHomePapers() {
      const papers = bank.registry.papers.slice(0, 4);
      $('homePapers').innerHTML = papers.map(p => {
        const qs = (p.questions || []).map(r => (r && typeof r === 'object') ? r : bank.findQuestion(r)).filter(Boolean);
        const done = qs.filter(q => recordOf(q.id)).length;
        const correct = qs.filter(q => recordOf(q.id) && recordOf(q.id).correct).length;
        const progress = qs.length ? Math.round(done / qs.length * 100) : 0;
        return `<div class="paper-item" role="button" tabindex="0" data-action="openPaper" data-name="${EA(p.name)}">
          <div class="paper-name">${E(p.name)}</div>
          <div class="paper-meta">
            <span>📝 ${qs.length}题</span><span>✅ ${correct}</span>
            <span>📋 ${(p.big || []).length}大题</span>
          </div>
          <div class="progress-bar"><div class="progress-fill" data-progress="${progress}"></div></div>
        </div>`;
      }).join('') || emptyState('📄', '暂无套题');
      scope.api.applyProgressBars($('homePapers'));
    }

    function renderHomeBig() {
      // 主页预览只展示有参考答案的大题；缺答案大题进入「仅自评」分区，避免默认入口误导
      const preview = bank.bigWithAnswer ? bank.bigWithAnswer().slice(0, 3) : bank.registry.big.slice(0, 3);
      $('homeBig').innerHTML = preview.map(scope.bigCard).join('') || emptyState('📋', '暂无大题');
    }

    function setHomeCat(cat) { state.homeCat = cat; renderHome(); }
    function setHomeMode(mode) { state.homeMode = mode; renderHome(); }
    function toggleDedup() { state.homeDedup = !state.homeDedup; renderHome(); }

    api.choicePool = choicePool;
    api.renderHome = renderHome;
    api.setHomeCat = setHomeCat;
    api.setHomeMode = setHomeMode;
    api.toggleDedup = toggleDedup;
  }

  global.CQ_UI_HOME = { attach };
})(window);
