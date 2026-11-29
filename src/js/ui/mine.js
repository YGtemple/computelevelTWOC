/**
 * ui/mine.js — 「我的」页：科目选择、考试指南、统计与学习数据分析。
 */
'use strict';

(function (global) {
  function attach(scope) {
    const { state, bank, store, C, doc, $, E, EA, records, recordOf, api } = scope;

    function getStats(list) {
      const total = list.length;
      let done = 0, correct = 0;
      list.forEach(q => { const r = recordOf(q.id); if (r) { done++; if (r.correct) correct++; } });
      return { total, done, correct, wrong: done - correct, rate: done > 0 ? Math.round(correct / done * 100) : 0 };
    }

    function renderMine() {
      $('examCatOptions').innerHTML = [
        { key: 'all', name: '全部科目' }, { key: 'c', name: 'C语言' }, { key: 'wps', name: '二级WPS Office' },
        { key: 'ms', name: '二级MS Office' }, { key: 'linux', name: '三级Linux' },
      ].map(o => `<button type="button" class="es-option ${state.selectedExamCat === o.key ? 'active' : ''}" data-action="selectExamCat" data-cat="${EA(o.key)}">
        <span class="es-name">${E(o.name)}</span></button>`).join('');
      $('examCatHint').textContent = state.selectedExamCat === 'all'
        ? '选择考试科目后，数据分析将仅针对该科目'
        : `已选择「${scope.catName(state.selectedExamCat)}」，数据分析仅针对该科目`;

      const stats = getStats(bank.allChoice());
      const studyMinutes = stats.done * 1.5;
      const studyHours = Math.floor(studyMinutes / 60);
      const studyMins = Math.round(studyMinutes % 60);
      const timeStr = studyHours > 0 ? studyHours + '时' + studyMins + '分' : studyMins + '分钟';
      $('mineStats').innerHTML = `
        <div class="stat-card"><div class="s-num">${stats.total}</div><div class="s-label">总题数</div></div>
        <div class="stat-card"><div class="s-num">${stats.done}</div><div class="s-label">已做题</div></div>
        <div class="stat-card"><div class="s-num green">${stats.correct}</div><div class="s-label">答对</div></div>
        <div class="stat-card"><div class="s-num red">${stats.wrong}</div><div class="s-label">答错</div></div>
        <div class="stat-card"><div class="s-num green">${stats.rate}%</div><div class="s-label">正确率</div></div>
        <div class="stat-card"><div class="s-num study-time">${E(timeStr)}</div><div class="s-label">学习时长</div></div>`;
      $('wrongCount').textContent = store.state.wrongs.length;
      $('favCount').textContent = store.state.favorites.length;

      renderGuideTabs();
      renderGuideContent();

      let level = '继续加油！';
      if (stats.done > 500) level = '刷题大师 🏆';
      else if (stats.done > 300) level = '刷题达人 ⭐';
      else if (stats.done > 100) level = '积极学习者 📖';
      else if (stats.done > 20) level = '入门学习者 🌱';
      $('mineLevel').textContent = level;

      renderAnalysis();
      applyCollapsedState();
    }

    function renderGuideTabs() {
      $('guideTabs').innerHTML = Object.keys(C.EXAM_GUIDE).map(key =>
        `<button type="button" class="guide-tab ${state.guideTab === key ? 'active' : ''}" data-action="switchGuideTab" data-cat="${EA(key)}">${E(C.EXAM_GUIDE[key].name.split(' ')[0])}</button>`
      ).join('');
    }

    function renderGuideContent() {
      const guide = C.EXAM_GUIDE[state.guideTab];
      if (!guide) return;
      let html = '<div class="guide-info-grid">';
      html += `<div class="guide-info-item"><div class="guide-info-num">${E(guide.duration)}</div><div class="guide-info-label">考试时长</div></div>`;
      html += `<div class="guide-info-item"><div class="guide-info-num">${E(guide.score)}</div><div class="guide-info-label">满分</div></div>`;
      html += `<div class="guide-info-item"><div class="guide-info-num">${E(guide.pass)}</div><div class="guide-info-label">合格线</div></div>`;
      html += `<div class="guide-info-item"><div class="guide-info-num">${guide.structure.length}部分</div><div class="guide-info-label">题型</div></div></div>`;
      html += '<div class="guide-section"><div class="guide-section-title">📝 试卷结构</div><div class="guide-structure">';
      guide.structure.forEach(item => {
        html += `<div class="guide-structure-item"><span class="guide-structure-name">${E(item.name)}</span><span class="guide-structure-score">${E(item.score)}</span></div>`;
      });
      html += '</div></div>';
      guide.content.forEach(section => {
        const icon = section.title.includes('备考') ? '💡' : section.title.includes('范围') ? '📚' : section.title.includes('题型') ? '🔍' : '📌';
        html += `<div class="guide-section"><div class="guide-section-title">${icon} ${E(section.title)}</div><ul class="guide-list">`;
        section.items.forEach(item => { html += `<li>${E(item)}</li>`; });
        html += '</ul></div>';
      });
      $('guideContent').innerHTML = html;
    }

    function toggleSection(name) {
      const body = $(name + 'Body');
      const icon = $(name + 'Icon');
      if (!body || !icon) return;
      const expanded = !body.classList.contains('is-hidden');
      if (expanded) body.classList.add('is-hidden');
      else body.classList.remove('is-hidden');
      icon.textContent = expanded ? '▶' : '▼';
      body.parentElement.querySelector('[data-action="toggleSection"]').setAttribute('aria-expanded', String(!expanded));
      state.collapsedSections[name] = !expanded;
    }

    function applyCollapsedState() {
      for (const name of Object.keys(state.collapsedSections)) {
        if (state.collapsedSections[name]) {
          const body = $(name + 'Body'); const icon = $(name + 'Icon');
          if (body) body.classList.add('is-hidden');
          if (icon) icon.textContent = '▶';
        }
      }
    }

    function selectExamCat(cat) { state.selectedExamCat = cat; renderMine(); }
    function switchGuideTab(cat) { state.guideTab = cat; renderGuideTabs(); renderGuideContent(); }

    function renderAnalysis() {
      const selCat = state.selectedExamCat;
      let filteredQs = bank.allChoice();
      if (selCat !== 'all') filteredQs = filteredQs.filter(q => q.cat === selCat || (selCat === 'ms' && ['ms1', 'ms2'].includes(q.cat)) || (selCat === 'wps' && q.cat === 'wps1'));

      const catsToShow = selCat === 'all' ? ['c', 'public', 'ms', 'wps', 'linux'] : [selCat];
      const catLabel = { c: 'C语言', public: '公共基础', ms: '二级MS Office', wps: '二级WPS Office', linux: '三级Linux' };
      const catStats = {};
      for (const cat of catsToShow) {
        const catQs = filteredQs.filter(q => q.cat === cat || (cat === 'ms' && ['ms1', 'ms2'].includes(q.cat)) || (cat === 'wps' && q.cat === 'wps1'));
        const doneQs = catQs.filter(q => recordOf(q.id));
        const correctQs = doneQs.filter(q => recordOf(q.id).correct);
        catStats[cat] = {
          total: catQs.length, done: doneQs.length, correct: correctQs.length,
          wrong: doneQs.length - correctQs.length,
          rate: doneQs.length ? Math.round(correctQs.length / doneQs.length * 100) : 0,
          progress: catQs.length ? Math.round(doneQs.length / catQs.length * 100) : 0,
        };
      }

      $('catProgress').innerHTML = catsToShow.map(cat => {
        const s = catStats[cat];
        return `<div class="progress-row"><div class="progress-label"><span class="pl-name">${E(catLabel[cat] || cat)}</span><span class="pl-val">${s.done}/${s.total}题 (${s.progress}%)</span></div>
          <div class="progress-track"><div class="progress-fill ${EA(cat)}" data-progress="${s.progress}"></div></div></div>`;
      }).join('');

      $('catAccuracy').innerHTML = catsToShow.map(cat => {
        const s = catStats[cat];
        const accClass = s.rate >= 70 ? 'accuracy-high' : s.rate >= 50 ? 'accuracy-mid' : 'accuracy-low';
        return `<div class="progress-row"><div class="progress-label"><span class="pl-name">${E(catLabel[cat] || cat)}</span><span class="pl-val ${accClass}">${s.done ? s.rate + '%' : '未开始'} (${s.correct}/${s.done})</span></div>
          <div class="progress-track"><div class="progress-fill ${accClass}" data-progress="${s.done ? s.rate : 0}"></div></div></div>`;
      }).join('');
      scope.applyProgressBars($('catAccuracy'));
      scope.applyProgressBars($('catProgress'));

      const starQs = filteredQs.filter(q => !!q.is_star);
      const starDone = starQs.filter(q => recordOf(q.id));
      const starCorrect = starDone.filter(q => recordOf(q.id).correct);
      const starRate = starDone.length ? Math.round(starCorrect.length / starDone.length * 100) : 0;
      const normalQs = filteredQs.filter(q => !q.is_star);
      const normalDone = normalQs.filter(q => recordOf(q.id));
      const normalCorrect = normalDone.filter(q => recordOf(q.id).correct);
      const normalRate = normalDone.length ? Math.round(normalCorrect.length / normalDone.length * 100) : 0;
      const highFreq = filteredQs.filter(q => q.frequency === '高频');
      const highDone = highFreq.filter(q => recordOf(q.id));
      const highCorrect = highDone.filter(q => recordOf(q.id).correct);
      const highRate = highDone.length ? Math.round(highCorrect.length / highDone.length * 100) : 0;

      const diffCard = (label, rate, done, correct) => `
        <div class="difficulty-card"><div class="dc-label">${E(label)}</div>
        <div class="dc-value ${rate >= 70 ? 'green' : rate >= 50 ? 'orange' : 'red'}">${done ? rate + '%' : '-'}</div>
        <div class="dc-sub">${correct}/${done}题</div></div>`;
      $('difficultyAnalysis').innerHTML = `<div class="difficulty-grid">
        ${diffCard('精选题正确率', starRate, starDone.length, starCorrect.length)}
        ${diffCard('普通题正确率', normalRate, normalDone.length, normalCorrect.length)}
        ${diffCard('高频题正确率', highRate, highDone.length, highCorrect.length)}
        <div class="difficulty-card"><div class="dc-label">错题重练</div><div class="dc-value orange">${store.state.wrongs.length}</div><div class="dc-sub">道待复习</div></div>
      </div>`;

      const tagStats = {};
      for (const q of filteredQs) {
        const r = recordOf(q.id);
        if (!r) continue;
        for (const tag of (q.tags || [])) {
          if (!tagStats[tag]) tagStats[tag] = { done: 0, correct: 0 };
          tagStats[tag].done++;
          if (r.correct) tagStats[tag].correct++;
        }
      }
      const tagList = Object.entries(tagStats).filter(([, s]) => s.done >= 3)
        .map(([name, s]) => ({ name, rate: Math.round(s.correct / s.done * 100), done: s.done, correct: s.correct }))
        .sort((a, b) => a.rate - b.rate);
      const weakTags = tagList.filter(t => t.rate < 60).slice(0, 5);
      const strongTags = tagList.filter(t => t.rate >= 80).slice(0, 3);

      let weakHtml = '';
      if (!weakTags.length) {
        weakHtml = tagList.length === 0
          ? '<div class="analysis-empty">多刷一些题目后会显示薄弱知识点分析</div>'
          : '<div class="analysis-empty good">🎉 暂无明显薄弱知识点，继续保持！</div>';
      } else {
        weakHtml = '<div class="weak-list">' + weakTags.map(t =>
          `<div class="weak-item"><span class="wi-name">${E(scope.tagName(t.name))}</span><span class="wi-rate">正确率 ${t.rate}% (${t.correct}/${t.done})</span></div>`).join('') + '</div>';
      }
      if (strongTags.length) {
        weakHtml += '<div class="weak-strong">擅长知识点：</div><div class="weak-list">' + strongTags.map(t =>
          `<div class="weak-item good"><span class="wi-name">${E(scope.tagName(t.name))}</span><span class="wi-rate">正确率 ${t.rate}%</span></div>`).join('') + '</div>';
      }
      $('weakPoints').innerHTML = weakHtml;

      // 通过率为基于本地作答记录的估算，不代表官方通过概率
      const filteredIds = new Set(filteredQs.map(q => String(q.id)));
      const totalDone = Object.keys(records()).filter(id => filteredIds.has(id)).length;
      const totalCorrect = Object.entries(records()).filter(([id, r]) => filteredIds.has(id) && r.correct).length;
      const overallRate = totalDone > 0 ? totalCorrect / totalDone : 0;
      const rateScore = Math.min(overallRate * 100, 100) * 0.6;
      const volumeScore = Math.min(totalDone / 200 * 100, 100) * 0.4;
      const passScore = Math.round(rateScore + volumeScore);
      let passLevel, passDesc;
      if (passScore >= 85) { passLevel = '状态优秀'; passDesc = '当前练习记录表现优秀，保持刷题节奏。'; }
      else if (passScore >= 70) { passLevel = '基础较扎实'; passDesc = '建议继续巩固薄弱环节。'; }
      else if (passScore >= 50) { passLevel = '中等'; passDesc = '有一定基础，还需加大刷题量，重点攻克错题。'; }
      else if (passScore >= 30) { passLevel = '偏低'; passDesc = '刷题量不足或正确率偏低，建议制定学习计划每天坚持。'; }
      else { passLevel = '起步阶段'; passDesc = '建议从基础知识点开始，循序渐进地刷题。'; }
      $('passPredict').innerHTML = `
        <div class="pp-label">学习状态评估（本地记录估算，非官方通过率）</div>
        <div class="pp-score">${passScore}分</div>
        <div class="pp-label pp-level">${E(passLevel)}</div>
        <div class="pp-bar"><div class="pp-bar-fill" data-progress="${passScore}"></div></div>
        <div class="pp-desc">${E(passDesc)}</div>
        <div class="pp-desc pp-sub">正确率得分：${Math.round(rateScore)}分 | 刷题量得分：${Math.round(volumeScore)}分</div>`;
      scope.applyProgressBars($('passPredict'));

      const advices = [];
      const catTotal = filteredQs.length;
      const catDonePct = catTotal > 0 ? Math.round(totalDone / catTotal * 100) : 0;
      if (totalDone < 50) advices.push({ type: 'warn', title: '📚 增加刷题量', text: `目前仅完成${totalDone}道题（占该科目${catDonePct}%），建议每天至少刷20-30道题。` });
      else if (totalDone < 200) advices.push({ type: '', title: '📖 保持刷题节奏', text: `已完成${totalDone}道题（占${catDonePct}%），继续保持每天10-20道。` });
      else advices.push({ type: 'success', title: '🎉 刷题量充足', text: '题量充足，重点放在错题复习和套题模拟上。' });
      if (totalDone > 20) {
        if (overallRate < 0.5) advices.push({ type: 'danger', title: '⚠️ 正确率需提升', text: `当前正确率${Math.round(overallRate * 100)}%偏低，建议先看知识点讲解再回来刷题。` });
        else if (overallRate < 0.7) advices.push({ type: 'warn', title: '💪 巩固基础', text: '建议重点复习错题本中的题目，理解每道题的解析。' });
        else advices.push({ type: 'success', title: '✅ 正确率良好', text: '基础扎实，可以开始做套题模拟，训练考试节奏。' });
      }
      if (weakTags.length) advices.push({ type: 'danger', title: '🎯 重点攻克薄弱环节', text: `以下知识点正确率低于60%：${weakTags.map(t => scope.tagName(t.name)).join('、')}。` });
      if (store.state.wrongs.length > 10) advices.push({ type: 'warn', title: '📕 及时复习错题', text: `错题本中有${store.state.wrongs.length}道错题，建议定期复习。` });
      $('studyAdvice').innerHTML = '<div class="advice-list">' + advices.map(a =>
        `<div class="advice-item ${a.type}"><div class="ai-title">${E(a.title)}</div>${E(a.text)}</div>`).join('') + '</div>';
    }

    Object.assign(api, {
      renderMine, getStats, toggleSection, selectExamCat, switchGuideTab, renderAnalysis,
    });
  }

  global.CQ_UI_MINE = { attach };
})(window);
