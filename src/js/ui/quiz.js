/**
 * ui/quiz.js — 刷题核心：练习列表构造、题目渲染、作答判定、题卡面板、复制与复习入口。
 */
'use strict';

(function (global) {
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

  function attach(scope) {
    const { state, bank, store, loader, C, doc, win, $, E, EA, NL, records, recordOf, isFav, isWrong, switchPage, api } = scope;

    function buildPracticeList(list, mode) {
      const seen = new Set();
      const unique = list.filter(q => {
        const sig = bank.questionSignature(q);
        if (seen.has(sig)) return false;
        seen.add(sig);
        return true;
      });
      if (mode === 'sequential' || mode === 'special' || mode === 'wrong') {
        const pending = unique.filter(q => !recordOf(q.id));
        const completed = unique.filter(q => recordOf(q.id));
        return pending.concat(completed);
      }
      const recent = new Set(state.recentQuestionIds || []);
      const fresh = unique.filter(q => !recent.has(String(q.id)));
      return (fresh.length >= Math.min(10, unique.length) ? fresh : unique).sort(() => Math.random() - 0.5);
    }

    function rememberQuestion(q) {
      if (!q || state.currentPaper) return;
      const next = (state.recentQuestionIds || []).filter(id => id !== String(q.id));
      next.push(String(q.id));
      state.recentQuestionIds = next.slice(-C.RECENT_QUESTION_LIMIT);
    }

    function getQuizKey() {
      if (state.currentPaper) return 'paper_' + state.currentPaper;
      if (state.quizMode === 'sequential') return 'seq_' + state.homeCat + '_' + state.homeMode;
      return state.quizMode;
    }

    function updateLastPosition() {
      state.lastPositions[getQuizKey()] = state.quizIndex;
    }

    async function startQuiz(mode) {
      state.quizMode = mode;
      state.currentPaper = null;
      let list = [];
      if (mode === 'wrong') {
        list = store.state.wrongs.map(id => bank.findQuestion(id)).filter(Boolean);
      } else if (mode === 'sequential' || mode === 'random') {
        const manifest = loader.manifest;
        const cats = state.homeCat === 'all'
          ? (manifest ? manifest.subjects.map(s => s.key) : [])
          : [state.homeCat];
        await loader.ensureChoices(cats).catch(() => {});
        list = api.choicePool();
      }
      state.quizList = buildPracticeList(list, mode);
      if (!state.quizList.length) {
        win.alert(mode === 'wrong' ? '暂无错题，继续加油！' : '暂无题目');
        return;
      }
      const savedIdx = state.lastPositions[getQuizKey()];
      state.quizIndex = (savedIdx !== undefined && savedIdx < state.quizList.length) ? savedIdx : 0;
      state.qlPage = Math.floor(state.quizIndex / C.QL_PAGE_SIZE);
      state.startTime = Date.now();
      switchPage('quiz');
      renderQuestion();
    }

    function currentQuestion() { return state.quizList[state.quizIndex] || null; }

    function updateQuizStats() {
      const list = state.quizList;
      const done = list.filter(q => recordOf(q.id)).length;
      const correct = list.filter(q => { const r = recordOf(q.id); return r && r.correct; }).length;
      const wrong = done - correct;
      const rate = done > 0 ? Math.round(correct / done * 100) : 0;
      $('qTotal').textContent = list.length;
      $('qDone').textContent = done;
      $('qCorrect').textContent = correct;
      $('qWrong').textContent = wrong;
      $('qRate').textContent = rate + '%';
    }

    function renderQuestion() {
      updateLastPosition();
      const q = currentQuestion();
      if (!q) return;
      updateQuizStats();

      if (state.startTime) {
        const elapsed = Math.floor((Date.now() - state.startTime) / 1000);
        const mins = Math.floor(elapsed / 60).toString().padStart(2, '0');
        const secs = (elapsed % 60).toString().padStart(2, '0');
        $('quizTimer').textContent = `⏱ ${mins}:${secs}`;
      }

      $('quizNum').textContent = `第${state.quizIndex + 1}题`;
      $('quizProgress').textContent = `(${state.quizIndex + 1}/${state.quizList.length})`;

      const rec = recordOf(q.id);
      const catMapTags = [`<span class="tag tag-${EA(q.cat)}">${E(scope.catName(q.cat))}</span>`];
      if (q.frequency) catMapTags.push(`<span class="tag">${E(q.frequency)}</span>`);
      if (q.is_star) catMapTags.push('<span class="tag tag-star">⭐精选</span>');
      $('quizTags').innerHTML = catMapTags.join('');

      const qText = $('questionText');
      qText.textContent = q.q;
      const codeBlock = $('codeBlock');
      if (q.code) { codeBlock.classList.remove('is-hidden'); codeBlock.textContent = q.code; }
      else { codeBlock.classList.add('is-hidden'); codeBlock.textContent = ''; }

      const optionsList = $('optionsList');
      optionsList.innerHTML = q.opts.map((opt, i) => {
        const letter = LETTERS[i];
        let cls = 'option';
        if (rec) {
          if (letter === q.ans) cls += ' correct';
          else if (rec.selected === letter) cls += ' wrong';
        }
        return `<button type="button" class="${cls}" data-action="selectOption" data-idx="${i}" ${rec ? 'disabled' : ''}>
          <span class="opt-letter">${letter}</span><span class="opt-text">${E(opt)}</span>
        </button>`;
      }).join('');

      $('feedbackArea').innerHTML = '';

      const answerSection = $('answerSection');
      if (rec) {
        answerSection.classList.remove('is-hidden');
        $('correctAns').textContent = q.ans;
        const yourRow = $('yourAnsRow');
        if (rec.selected) {
          yourRow.classList.remove('is-hidden');
          $('yourAns').textContent = rec.selected;
          $('yourAns').className = rec.correct ? 'ans-correct' : 'ans-wrong';
        } else yourRow.classList.add('is-hidden');
        $('expText').textContent = q.exp || '暂无解析';
        const wrongExps = $('wrongExps');
        wrongExps.innerHTML = '';
        if (q.wrong_exps && q.wrong_exps.length) {
          wrongExps.innerHTML = q.wrong_exps.map(w => `<div class="wrong-exp-item">⚠️ ${E(w)}</div>`).join('');
        }
        const detail = $('detailExp');
        detail.classList.add('is-hidden');
        const de = q.detailed_exp;
        if (de) {
          detail.innerHTML = [
            de.think ? `<div class="de-block"><div class="de-title">解题思路</div><div>${NL(de.think)}</div></div>` : '',
            de.knowledge ? `<div class="de-block"><div class="de-title">涉及知识点</div><div>${NL(de.knowledge)}</div></div>` : '',
            de.mistake ? `<div class="de-block"><div class="de-title">易错点</div><div>${NL(de.mistake)}</div></div>` : '',
            de.extend ? `<div class="de-block"><div class="de-title">拓展</div><div>${NL(de.extend)}</div></div>` : '',
          ].join('');
        } else detail.innerHTML = '';
      } else {
        answerSection.classList.add('is-hidden');
      }

      const favBtn = $('favBtn');
      favBtn.textContent = isFav(q.id) ? '★ 已收藏' : '☆ 收藏';
      const wrongBtn = $('wrongBtn');
      wrongBtn.textContent = isWrong(q.id) ? '✓ 已入错题' : '✕ 错题';

      $('prevBtn').disabled = state.quizIndex === 0;
      $('nextBtn').textContent = state.quizIndex === state.quizList.length - 1 ? '完成' : '下一题';
    }

    function selectOption(idx) {
      const q = currentQuestion();
      if (!q || recordOf(q.id)) return;
      const letter = String.fromCharCode(65 + idx);
      const correct = letter === q.ans;
      const firstAnswer = !recordOf(q.id);
      store.recordAnswer(q.id, { selected: letter, correct });
      if (firstAnswer) {
        const today = new Date().toDateString();
        if (state.todayDate !== today) { state.todayDate = today; state.todayCount = 0; }
        state.todayCount += 1;
      }
      rememberQuestion(q);
      renderQuestion();
    }

    function prevQuestion() { if (state.quizIndex > 0) { state.quizIndex--; renderQuestion(); } }
    function nextQuestion() {
      if (state.quizIndex < state.quizList.length - 1) { state.quizIndex++; renderQuestion(); }
      else { win.alert('已完成本组题目！'); scope.goBack(); }
    }

    function toggleFav() {
      const q = currentQuestion();
      if (!q) return;
      store.toggleFavorite(q.id);
      renderQuestion();
    }

    function toggleWrong() {
      const q = currentQuestion();
      if (!q) return;
      if (isWrong(q.id)) store.removeWrong(q.id);
      else store.recordAnswer(q.id, { selected: recordOf(q.id) && recordOf(q.id).selected, correct: false });
      renderQuestion();
    }

    function toggleDetail() {
      const el = $('detailExp');
      const btn = doc.querySelector('[data-action="toggleDetail"]');
      const hidden = el.classList.contains('is-hidden');
      el.classList.toggle('is-hidden', !hidden);
      if (btn) btn.textContent = hidden ? '收起详细解析 ▲' : '查看详细解析 ▼';
    }

    function fallbackCopy(text) {
      const ta = doc.createElement('textarea');
      ta.value = text;
      doc.body.appendChild(ta);
      ta.select();
      try { doc.execCommand('copy'); win.alert('题目已复制到剪贴板！'); }
      catch { win.alert('复制失败，请手动复制'); }
      doc.body.removeChild(ta);
    }

    function copyQuestion() {
      const q = currentQuestion();
      if (!q) return;
      let text = '【题目】' + q.q + '\n\n';
      if (q.code) text += '【代码】\n' + q.code + '\n\n';
      q.opts.forEach((opt, i) => { text += LETTERS[i] + '. ' + opt + '\n'; });
      text += '\n【答案】' + q.ans + '\n【解析】' + (q.exp || '暂无解析') + '\n';
      if (q.detailed_exp) {
        const de = q.detailed_exp;
        if (de.think) text += '\n解题思路：' + de.think + '\n';
        if (de.knowledge) text += '知识点：' + de.knowledge + '\n';
        if (de.mistake) text += '易错点：' + de.mistake + '\n';
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => win.alert('题目已复制到剪贴板！')).catch(() => fallbackCopy(text));
      } else fallbackCopy(text);
    }

    function jumpToQuestion() {
      const input = win.prompt('输入题号（1-' + state.quizList.length + '）：', String(state.quizIndex + 1));
      const n = parseInt(input, 10);
      if (!isNaN(n) && n >= 1 && n <= state.quizList.length) { state.quizIndex = n - 1; state.qlPage = Math.floor(state.quizIndex / C.QL_PAGE_SIZE); renderQuestion(); }
    }

    function toggleQuestionList() {
      const panel = $('qlPanel');
      panel.classList.toggle('show');
      renderQLGrid();
    }

    function closeQLOnBg(e) { if (e.target === $('qlPanel')) $('qlPanel').classList.remove('show'); }

    function renderQLGrid() {
      const size = C.QL_PAGE_SIZE;
      const totalPages = Math.max(1, Math.ceil(state.quizList.length / size));
      if (state.qlPage >= totalPages) state.qlPage = totalPages - 1;
      const start = state.qlPage * size;
      const slice = state.quizList.slice(start, start + size);
      $('qlGrid').innerHTML = slice.map((q, i) => {
        const rec = recordOf(q.id);
        const cls = rec ? (rec.correct ? 'done-correct' : 'done-wrong') : (start + i === state.quizIndex ? 'current' : 'undone');
        return `<button type="button" class="q-num-btn ${cls}" data-action="qlGoto" data-idx="${start + i}">${start + i + 1}</button>`;
      }).join('');
      $('qlPageInfo').textContent = `${state.qlPage + 1}/${totalPages}`;
      $('qlPrevBtn').disabled = state.qlPage === 0;
      $('qlNextBtn').disabled = state.qlPage === totalPages - 1;
      const done = state.quizList.filter(q => recordOf(q.id)).length;
      $('qlStats').textContent = `已做 ${done}/${state.quizList.length}`;
    }

    function qlGoto(idx) { state.quizIndex = idx; state.qlPage = Math.floor(idx / C.QL_PAGE_SIZE); $('qlPanel').classList.remove('show'); renderQuestion(); }
    function qlPrevPage() { if (state.qlPage > 0) { state.qlPage--; renderQLGrid(); } }
    function qlNextPage() { state.qlPage++; renderQLGrid(); }

    function reviewQuestion(id) {
      const q = bank.findQuestion(id);
      if (!q) { win.alert('题目不存在或未加载'); return; }
      state.quizMode = 'review';
      state.currentPaper = null;
      state.quizList = [q];
      state.quizIndex = 0;
      switchPage('quiz');
      renderQuestion();
    }

    Object.assign(api, {
      buildPracticeList, rememberQuestion, startQuiz, renderQuestion,
      selectOption, prevQuestion, nextQuestion, toggleFav, toggleWrong,
      toggleDetail, copyQuestion, jumpToQuestion, toggleQuestionList, closeQLOnBg,
      qlGoto, qlPrevPage, qlNextPage, reviewQuestion,
    });
  }

  global.CQ_UI_QUIZ = { attach };
})(window);
