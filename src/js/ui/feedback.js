/**
 * ui/feedback.js — 反馈弹窗、进度导出/导入、清空确认。
 * 反馈仅在本地生成可复制文案，不联网上传；导入为本地文件合并。
 */
'use strict';

(function (global) {
  function attach(scope) {
    const { state, bank, store, doc, win, $, E, EA, api } = scope;

    function webDownload(text, filename) {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = url;
      a.download = filename;
      doc.body.appendChild(a);
      a.click();
      doc.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    function exportData() {
      const snapshot = store.exportSnapshot();
      const text = JSON.stringify(snapshot, null, 2);
      const filename = `computelevel-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const cap = win.Capacitor;
      // 原生壳：Filesystem 写入文档目录后调 Share 面板；不可用回退 Web 下载
      if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform() &&
          cap.Plugins && cap.Plugins.Filesystem) {
        const Fs = cap.Plugins.Filesystem;
        const directory = (Fs.Directory && Fs.Directory.Documents) || 'DOCUMENTS';
        Fs.writeFile({ path: filename, directory, contents: text, recursive: true })
          .then((res) => {
            if (cap.Plugins.Share) {
              cap.Plugins.Share.share({ title: '进度备份 ' + filename, files: res && res.uri ? [res.uri] : [] })
                .catch(() => {});
            }
          })
          .catch(() => webDownload(text, filename));
        return;
      }
      webDownload(text, filename);
    }

    function importData() {
      const input = $('importFile');
      if (!input) return;
      input.value = '';
      input.onchange = () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const data = JSON.parse(reader.result);
            const merged = store.importSnapshot(data);
            const answeredN = merged.answered || 0;
            const wrongN = (merged.wrongs || []).length;
            const favN = (merged.favorites || []).length;
            win.alert(`导入完成：合并作答 ${answeredN} 条，错题 ${wrongN} 条，收藏 ${favN} 条。`);
            if (scope.currentPage === 'mine') api.renderMine();
            else if (scope.currentPage === 'book') api.renderBook();
            else if (scope.currentPage === 'big') api.renderBig();
          } catch (err) {
            win.alert('导入失败：' + (err && err.message || '文件格式不正确'));
          }
        };
        reader.readAsText(file, 'utf-8');
      };
      input.click();
    }

    function openFeedback(context) {
      state.feedbackContext = context || null;
      state.feedbackIssue = '答案存疑';
      $('feedbackText').value = '';
      let metaText = '未关联具体题目';
      if (context && context.id) {
        const q = bank.findQuestion(context.id);
        if (q) metaText = `关联选择题 #${q.id}（${scope.catName(q.cat)}）`;
        else {
          const b = bank.findBig(context.id);
          if (b) metaText = `关联大题 #${b.id}（${scope.catName(b.cat)}）`;
        }
      } else if (context && context.kind === 'general') {
        metaText = '通用反馈（未关联题目）';
      }
      const meta = $('feedbackMeta');
      if (meta) meta.textContent = metaText;
      const fb = $('feedbackModal');
      fb.classList.remove('is-hidden');
      fb.classList.add('show');
      doc.querySelectorAll('[data-issue]').forEach(b => b.classList.toggle('active', b.dataset.issue === state.feedbackIssue));
    }

    function hideFeedback() {
      const fb = $('feedbackModal');
      fb.classList.remove('show');
      fb.classList.add('is-hidden');
    }

    function setFeedbackIssue(issue) {
      state.feedbackIssue = issue;
      doc.querySelectorAll('[data-issue]').forEach(b => b.classList.toggle('active', b.dataset.issue === issue));
    }

    function copyFeedback() {
      const note = $('feedbackText').value.trim();
      const ctx = state.feedbackContext;
      let id = '', cat = '', type = '', summary = '';
      if (ctx) {
        if (ctx.id) id = String(ctx.id);
        const q = ctx.id ? bank.findQuestion(ctx.id) : null;
        if (q) { cat = q.cat || ''; summary = q.q || ''; }
        else { const b = bank.findBig(ctx.id); if (b) { cat = b.cat || ''; type = b.type || b.qtype || ''; summary = b.title || b.question || ''; } }
      }
      const text = [
        `【等级考刷题题库 · 问题反馈】`,
        id ? `编号：${id}` : '',
        cat ? `科目：${scope.catName(cat)}` : '',
        type ? `题型：${scope.typeName(type)}` : '',
        ctx && ctx.kind ? `类型：${ctx.kind === 'big' ? '大题' : '选择题'}` : '',
        summary ? `题目摘要：${summary.slice(0, 80)}` : '',
        `问题：${state.feedbackIssue}`,
        note ? `补充说明：${note}` : '',
        '（本反馈仅在本地生成文案，不会自动上传；可复制后通过课程/资料来源渠道反馈。）',
      ].filter(Boolean).join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => win.alert('反馈内容已复制到剪贴板！')).catch(() => win.prompt('复制失败，请手动复制：', text));
      } else win.prompt('请复制反馈内容：', text);
    }

    function confirmClear() {
      const cm = $('confirmModal');
      cm.classList.remove('is-hidden');
      cm.classList.add('show');
    }
    function hideConfirm() {
      const cm = $('confirmModal');
      cm.classList.remove('show');
      cm.classList.add('is-hidden');
    }

    function clearAll() {
      store.clearAll();
      state.recentQuestionIds = [];
      state.todayCount = 0;
      state.collapsedSections = {};
      hideConfirm();
      win.alert('所有本地进度已清空！');
      api.renderMine();
    }

    Object.assign(api, {
      exportData, importData, openFeedback, hideFeedback, setFeedbackIssue,
      copyFeedback, confirmClear, hideConfirm, clearAll,
    });
  }

  global.CQ_UI_FEEDBACK = { attach };
})(window);
