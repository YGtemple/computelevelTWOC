/**
 * ui/mock.js — 模拟考试：组卷、计时、大题分区、交卷与本地估算评分。
 * 说明：大题分区仅供自评，不自动判分；评分仅基于本地选择题作答记录估算。
 */
'use strict';

(function (global) {
  function attach(scope) {
    const { state, bank, store, $, E, EA, switchPage, api } = scope;

    function startMockExam() {
      // 选择题随机抽 20 道（去重签名）；大题只从「有参考答案」池抽取，
      // 仅自评大题属于独立资料库，不进入默认练习/模考组卷。
      const choicePool = bank.deduplicatedChoice();
      const choiceQuestions = choicePool.sort(() => Math.random() - 0.5).slice(0, 20);
      const bigPool = bank.bigWithAnswer();
      const byType = (t) => bigPool.filter(b => (b.type || b.qtype) === t);
      const bigQuestions = ['fill', 'modify', 'design'].flatMap(t => {
        const arr = byType(t);
        return arr.length ? [arr[Math.floor(Math.random() * arr.length)]] : [];
      });

      state.mockExam = {
        active: true, startTime: Date.now(),
        totalChoice: choiceQuestions.length, totalBig: bigQuestions.length,
        choiceQuestions, bigQuestions, section: 'choice', bigIndex: 0,
      };
      state.examShowAnswers = {};
      state.quizMode = 'mock';
      state.currentPaper = null;
      state.quizList = choiceQuestions;
      state.quizIndex = 0;
      switchPage('quiz');
      renderMockHeader();
      api.renderQuestion();
      startExamTimer();
    }

    function startExamTimer() {
      clearInterval(state.examTimerInterval);
      state.examTimerInterval = setInterval(() => {
        if (!state.mockExam.active) return;
        const elapsed = Math.floor((Date.now() - state.mockExam.startTime) / 1000);
        const mins = Math.floor(elapsed / 60).toString().padStart(2, '0');
        const secs = (elapsed % 60).toString().padStart(2, '0');
        const timer = $('quizTimer');
        if (timer) timer.textContent = `⏱ ${mins}:${secs}`;
      }, 1000);
    }

    function renderMockHeader() {
      const m = state.mockExam;
      const btn = $('examBigBtn');
      if (btn) {
        btn.classList.add('is-shown');
        btn.textContent = m.section === 'choice' ? '📝 操作题' : '📝 下一大题';
      }
      const progress = $('quizProgress');
      if (progress) progress.textContent = m.section === 'choice'
        ? `选择题 ${state.quizIndex + 1}/${m.totalChoice}`
        : `大题 ${m.bigIndex + 1}/${m.totalBig}（自评）`;
    }

    function goToBigSection() {
      const m = state.mockExam;
      if (m.section === 'choice') {
        if (!m.bigQuestions.length) { submitFullExam(); return; }
        m.section = 'big';
        m.bigIndex = 0;
      } else {
        m.bigIndex += 1;
        if (m.bigIndex >= m.bigQuestions.length) { submitFullExam(); return; }
      }
      renderMockBig();
    }

    function renderMockBig() {
      const m = state.mockExam;
      const b = m.bigQuestions[m.bigIndex];
      const answered = bank.bigAnswered(b);
      const detail = $('bigDetailContent');
      detail.innerHTML = `
        <div class="big-detail-card">
          <div class="bd-meta"><span class="tag tag-${EA(b.cat)}">${E(scope.catName(b.cat))}</span><span class="tag tag-${EA(b.type || b.qtype)}">${E(scope.bigTypeLabel(b))}</span></div>
          <h2 class="bd-title">${E((b.title || b.question || '').slice(0, 60))}</h2>
          ${b.code ? `<pre class="bd-code"><code>${E(b.code)}</code></pre>` : ''}
          <div class="bd-question">${scope.NL(b.question || b.title || '')}</div>
          <div class="bd-actions">
            ${answered ? `<button type="button" class="detail-btn" data-action="toggleBigAnswer" aria-expanded="false">查看参考答案与解析 ▼</button>`
              : '<div class="bd-note">本题未收录参考答案与解析，仅可对照题目自评。</div>'}
          </div>
          <div class="bd-answer is-hidden" data-answer-box>
            ${b.answer ? `<div class="as-row"><span class="label">参考答案：</span><span class="ans-correct">${scope.NL(b.answer)}</span></div>` : ''}
            ${b.analysis ? `<div class="exp-text">${scope.NL(b.analysis)}</div>` : ''}
          </div>
        </div>`;
      renderMockHeader();
      switchPage('bigDetail');
    }

    function submitFullExam() {
      const m = state.mockExam;
      clearInterval(state.examTimerInterval);
      m.active = false;
      const elapsed = Math.floor((Date.now() - m.startTime) / 1000);
      const mins = Math.floor(elapsed / 60);
      const secs = elapsed % 60;
      const done = m.choiceQuestions.filter(q => store.state.answered[String(q.id)]).length;
      const correct = m.choiceQuestions.filter(q => store.state.answered[String(q.id)] && store.state.answered[String(q.id)].correct).length;
      const rate = done > 0 ? Math.round(correct / done * 100) : 0;
      const rateScore = Math.round(rate * 0.7);
      const volumeScore = Math.round(done / m.totalChoice * 30);
      const total = Math.min(rateScore + volumeScore, 100);
      let level, scoreClass;
      if (total >= 85) { level = '优秀'; scoreClass = 'good'; }
      else if (total >= 70) { level = '良好'; scoreClass = 'info'; }
      else if (total >= 60) { level = '及格'; scoreClass = 'warn'; }
      else { level = '待提升'; scoreClass = 'bad'; }

      const btn = $('examBigBtn');
      if (btn) btn.classList.remove('is-shown');
      $('analysisContent').innerHTML = `
        <div class="final-score-card">
          <div class="exam-score score-${scoreClass}">${total}<span>/100</span></div>
          <div class="exam-level score-${scoreClass}">${E(level)}</div>
          <div class="exam-detail">选择题 ${correct}/${done} 正确 · 大题 ${m.totalBig} 道（自评，未自动判分）</div>
          <div class="exam-time">用时：${mins}分${secs}秒</div>
          <div class="bd-note">本评分仅基于本地选择题作答记录估算，不代表官方成绩；大题未自动判分。</div>
        </div>`;
      switchPage('analysis');
    }

    Object.assign(api, { startMockExam, goToBigSection, submitFullExam });
  }

  global.CQ_UI_MOCK = { attach };
})(window);
