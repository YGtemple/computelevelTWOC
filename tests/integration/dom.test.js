'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { mountApp, clickEl, setInputValue, delay } = require('../helpers/jsdomApp');

function activePage(doc) {
  return doc.querySelector('.page.active')?.id || null;
}

async function waitFor(doc, cond, label, timeout = 1500) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (cond()) return;
    await delay(20);
  }
  throw new Error('等待超时：' + label);
}

test('DOM 集成：首屏核验披露、作答、收藏、搜索、分页、表格、反馈、导出导入、模考', async (t) => {
  const app = await mountApp();
  t.after(() => { try { app.dom.window.close(); } catch { /* noop */ } });
  const { win, doc, bank, storeFactory, localStorage } = app;

  // A. 首屏题量与核验披露
  assert.strictEqual(doc.getElementById('sbTotal').textContent, '7442');
  const note = doc.getElementById('sourceNote').textContent;
  assert.ok(note.includes('未逐题核定'), '须披露答案未逐题核定');
  assert.ok(note.includes('排除'), '须披露空题干排除规则');
  const fbModal = doc.getElementById('feedbackModal');
  assert.ok(fbModal.classList.contains('is-hidden'), '反馈弹窗初始关闭');

  // B. 顺序刷题：作答判分 + 收藏持久化
  clickEl(win, doc.querySelector('[data-action="startQuiz"][data-mode="sequential"]'));
  await waitFor(doc, () => activePage(doc) === 'page-quiz', '进入刷题页');
  await waitFor(doc, () => doc.querySelectorAll('#optionsList [data-action="selectOption"]').length > 0, '渲染选项');

  const options = doc.querySelectorAll('#optionsList [data-action="selectOption"]');
  clickEl(win, options[0]);
  await waitFor(doc, () => !doc.getElementById('answerSection').classList.contains('is-hidden'), '展示答案解析');
  assert.ok(doc.getElementById('correctAns').textContent.trim().length > 0, '正确答案非空');

  const afterAnswer = JSON.parse(localStorage.getItem('cquiz_v16'));
  assert.strictEqual(Object.keys(afterAnswer.answered).length, 1, '作答写入本地记录');

  clickEl(win, doc.getElementById('favBtn'));
  const afterFav = JSON.parse(localStorage.getItem('cquiz_v16'));
  assert.strictEqual(afterFav.favorites.length, 1, '收藏写入本地记录');

  // C. 全局搜索
  clickEl(win, doc.querySelector('[data-action="goBack"]'));
  await waitFor(doc, () => activePage(doc) === 'page-home', '返回主页');
  setInputValue(win, doc.getElementById('searchInput'), '函数');
  await waitFor(doc, () => doc.getElementById('searchResultsList').children.length > 0, '搜索出结果');

  // D. 大题分层：默认「有参考答案」分区，「仅自评」分区含徽标与分页
  clickEl(win, doc.querySelector('[data-action="switchPage"][data-page="big"]'));
  await waitFor(doc, () => doc.getElementById('bigList').children.length > 0, '大题列表渲染');
  const tabs = doc.getElementById('bigViewTabs');
  assert.ok(tabs && tabs.children.length === 2, '大题分层切换按钮');
  const answeredN = bank.bigWithAnswer().length;
  const selfN = bank.bigWithoutAnswer().length;
  assert.strictEqual(answeredN, 28, '有参考答案大题 28 道');
  assert.strictEqual(selfN, 721, '仅自评大题 721 道');

  const selfTab = [...tabs.querySelectorAll('[data-action="setBigView"]')].find(b => b.dataset.view === 'self');
  clickEl(win, selfTab);
  await waitFor(doc, () => doc.querySelector('.tag-warn'), '仅自评分区含「暂无参考答案」徽标');
  assert.ok(doc.querySelector('.list-pager'), '仅自评大题列表含分页器');
  let info = doc.querySelector('.pager-info').textContent;
  assert.ok(info.includes('第 1 /'), '首页分页信息');
  const nextBtn = [...doc.querySelectorAll('.pager-btn')].find(b => b.textContent.includes('下一页'));
  assert.ok(nextBtn && !nextBtn.disabled, '下一页可用');
  clickEl(win, nextBtn);
  await waitFor(doc, () => doc.querySelector('.pager-info').textContent.includes('第 2 /'), '翻到第 2 页');

  // D2. 选择题去重视图：默认开启，原始台账保留
  const dedupCount = bank.deduplicatedChoice().length;
  const rawCount = bank.allChoice().length;
  assert.ok(dedupCount < rawCount, '去重后题量少于原始台账');
  assert.strictEqual(bank.duplicateGroups().length, 20, '重复签名台账 20 组');

  // E. 知识点 Markdown 表格转 HTML
  clickEl(win, doc.querySelector('[data-action="switchPage"][data-page="knowledge"]'));
  await waitFor(doc, () => doc.getElementById('knowledgeList').children.length > 0, '知识点列表渲染');
  const tableKb = bank.registry.knowledge.find(k => (k.content || '').includes('|'));
  assert.ok(tableKb, '存在含管道表的知识点样本');
  const kbItem = doc.querySelector(`[data-action="openKnowledge"][data-id="${String(tableKb.id).replace(/"/g, '&quot;')}"]`);
  clickEl(win, kbItem);
  await waitFor(doc, () => doc.getElementById('knowledgeDetailContent').innerHTML.includes('md-table'), '知识点详情渲染表格');

  // F. 反馈弹窗（本地生成，不联网）
  clickEl(win, doc.querySelector('[data-action="switchPage"][data-page="mine"]'));
  await waitFor(doc, () => activePage(doc) === 'page-mine', '进入我的页');
  clickEl(win, doc.querySelector('[data-action="openFeedback"][data-kind="general"]'));
  assert.ok(doc.getElementById('feedbackModal').classList.contains('show'), '反馈弹窗打开');
  assert.ok(doc.getElementById('feedbackMeta').textContent.includes('通用反馈'));
  const issueBtn = [...doc.querySelectorAll('[data-action="setFeedbackIssue"]')].find(b => b.dataset.issue === '题干有误');
  clickEl(win, issueBtn);
  assert.ok(issueBtn.classList.contains('active'), '问题类型切换高亮');
  doc.getElementById('feedbackText').value = '示例：答案应为 B';
  clickEl(win, doc.querySelector('[data-action="copyFeedback"]'));
  clickEl(win, doc.querySelector('[data-action="hideFeedback"]'));
  assert.ok(doc.getElementById('feedbackModal').classList.contains('is-hidden'), '反馈弹窗关闭');

  // G. 导出快照 + 导入冲突合并（存储层）
  const snapshot = JSON.parse(localStorage.getItem('cquiz_v16'));
  assert.ok(snapshot.app === undefined || snapshot.schema === 16, '本地快照结构可导出');
  const mem = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const fresh = storeFactory(mem);
  fresh.load();
  const merged = fresh.importSnapshot(snapshot);
  assert.ok(merged.merged, '导入完成并合并');
  assert.strictEqual(merged.imported >= 2, true, '作答/收藏条目计入导入');
  // 先在空库导入一次，再二次导入：firstCorrect 保留、count 累加
  const again = fresh.importSnapshot(snapshot);
  const id = Object.keys(fresh.state.answered)[0];
  assert.ok(fresh.state.answered[id].count >= 2, '二次导入次数累加');

  // H. 模拟考试入口
  clickEl(win, doc.querySelector('[data-action="switchPage"][data-page="home"]'));
  await waitFor(doc, () => activePage(doc) === 'page-home', '回到主页');
  clickEl(win, doc.querySelector('[data-action="startMockExam"]'));
  await waitFor(doc, () => activePage(doc) === 'page-quiz', '进入模拟考试');
});
