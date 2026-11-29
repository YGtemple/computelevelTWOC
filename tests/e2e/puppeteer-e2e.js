'use strict';
/**
 * puppeteer-e2e.js — 真实 Chromium 端到端冒烟（可重复，无人工干预）。
 *
 * 覆盖：首屏题量/披露、作答判分、收藏、全局搜索、大题分页/分层、知识点表格、
 * 反馈弹窗、真实文件选择器导入（uploadFile 到隐藏 <input type=file>）、导出备份、
 * 重复签名去重视图、模拟考试、SW 离线命中、390px 窄屏无横向溢出、console 无错。
 *
 * 前置：先运行 `node scripts/build.js` 生成分块 dist/。
 * 浏览器：puppeteer-core + 系统 Chromium（--no-sandbox，容器环境）。
 * 不覆盖：真机安装与系统文件权限（由 Capacitor 原生桥接文档说明）。
 */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
function optionalRequire(name, fallbackPath) {
  try { return require(name); } catch { return require(fallbackPath); }
}
const puppeteer = optionalRequire('puppeteer-core', '/opt/runtime/nodejs/node_modules/puppeteer-core');

const ROOT = path.resolve(__dirname, '..', '..');
const DIST = path.join(ROOT, 'dist');
const CHROME = process.env.CHROME_BIN || '/usr/local/bin/chromium';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      let file = path.join(DIST, rel);
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}/` });
    });
  });
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function activePage(page) {
  return page.evaluate(() => document.querySelector('.page.active')?.id || null);
}

/** 通过 DOM click() 派发，绕过 Puppeteer 可见性/遮挡判定（事件委托一致）。 */
async function domClick(page, selector) {
  const ok = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    el.click();
    return true;
  }, selector);
  if (!ok) throw new Error('未找到可点击元素：' + selector);
}

async function main() {
  if (!fs.existsSync(DIST)) throw new Error('dist/ 不存在，请先 node scripts/build.js');
  const { server, baseUrl } = await startServer();
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    dumpio: false,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  const page = await browser.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('crash', () => consoleErrors.push('PAGE_CRASH'));
  browser.on('disconnected', () => consoleErrors.push('BROWSER_DISCONNECTED'));
  page.on('dialog', (d) => d.dismiss());

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('sbTotal')?.textContent !== '–', { timeout: 5000 });

    // 1. 首屏题量与核验披露
    const total = await page.$eval('#sbTotal', el => el.textContent);
    record('首屏选择题题量 7442', total === '7442', `实测 ${total}`);
    const swSource = fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8');
    record('离线缓存名包含构建内容指纹', /const CACHE_NAME = "computelevel-v[^"]+-[0-9a-f]{12}"/.test(swSource));
    const note = await page.$eval('#sourceNote', el => el.textContent);
    record('披露答案未逐题核定', note.includes('未逐题核定'));
    record('披露空题干排除规则', note.includes('排除'));

    // 1b. 精确线上回归：搜索“指针”及 RandomAccessFile 条目不显示字面实体。
    await page.type('#searchInput', '指针');
    await page.waitForFunction(() => document.querySelectorAll('#searchResultsList .rq-text').length > 0, { timeout: 5000 });
    const pointerTexts = await page.$$eval('#searchResultsList .rq-text', els => els.map(el => el.textContent));
    record('搜索“指针”结果无字面实体或换行标签', pointerTexts.length > 0 && pointerTexts.every(t => !/&nbsp;|<br\s*\/?\s*>/i.test(t)));

    await page.$eval('#searchInput2', (el) => { el.value = 'RandomAccessFile'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForFunction(() => [...document.querySelectorAll('#searchResultsList .rq-text')].some(el => el.textContent.includes('RandomAccessFile')), { timeout: 5000 });
    const randomAccessTexts = await page.$$eval('#searchResultsList .rq-text', els => els.map(el => el.textContent));
    record('RandomAccessFile 精确条目无 &nbsp;', randomAccessTexts.some(t => t.includes('RandomAccessFile')) && randomAccessTexts.every(t => !t.includes('&nbsp;')), randomAccessTexts.join(' | ').slice(0, 180));

    // 1c. 精确线上回归：“算法的有穷性”作答后的解析不得显示字面 <br>。
    await page.$eval('#searchInput2', (el) => { el.value = '算法的有穷性'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForFunction(() => [...document.querySelectorAll('#searchResultsList .rq-text')].some(el => el.textContent.includes('算法的有穷性')), { timeout: 5000 });
    await domClick(page, '#searchResultsList [data-action="reviewQuestion"]');
    await page.waitForFunction(() => document.querySelector('.page.active')?.id === 'page-quiz', { timeout: 5000 });
    const finiteQuestion = await page.$eval('#questionText', el => el.textContent);
    record('进入“算法的有穷性”精确题目', finiteQuestion.includes('算法的有穷性') && !finiteQuestion.includes('&nbsp;'), finiteQuestion);
    await page.click('#optionsList [data-action="selectOption"]');
    await page.waitForFunction(() => !document.getElementById('answerSection').classList.contains('is-hidden'), { timeout: 3000 });
    const finiteExp = await page.$eval('#expText', el => ({ text: el.textContent, breaks: el.querySelectorAll('br').length }));
    record('“算法的有穷性”解析无字面 <br> 且真实换行', !/<br\s*\/?\s*>/i.test(finiteExp.text) && finiteExp.breaks >= 3, `brElements=${finiteExp.breaks}`);

    // 1d. 真实 reload：已做、今日做题、连续打卡全部从 localStorage 恢复。
    await domClick(page, '.nav-item[data-page="home"]');
    await page.waitForFunction(() => document.querySelector('.page.active')?.id === 'page-home', { timeout: 3000 });
    const readHomeStats = () => page.evaluate(() => ({
      done: document.getElementById('sbDone').textContent.trim(),
      today: document.getElementById('todayCount').textContent.trim(),
      streak: document.getElementById('streakDays').textContent.trim(),
    }));
    const beforeReload = await readHomeStats();
    record('作答后已做/今日/连续均为 1', beforeReload.done === '1' && beforeReload.today === '1' && beforeReload.streak === '1', JSON.stringify(beforeReload));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('sbTotal')?.textContent === '7442', { timeout: 5000 });
    const afterReload = await readHomeStats();
    record('真实 reload 后已做/今日/连续仍为 1', afterReload.done === '1' && afterReload.today === '1' && afterReload.streak === '1', JSON.stringify(afterReload));

    // 2. 作答判分
    await page.click('[data-action="startQuiz"][data-mode="sequential"]');
    await page.waitForFunction(() => document.querySelector('.page.active')?.id === 'page-quiz', { timeout: 5000 });
    await page.waitForFunction(() => document.querySelectorAll('#optionsList [data-action="selectOption"]').length > 0, { timeout: 5000 });
    await page.click('#optionsList [data-action="selectOption"]');
    await page.waitForFunction(() => !document.getElementById('answerSection').classList.contains('is-hidden'), { timeout: 3000 });
    const correctAns = await page.$eval('#correctAns', el => el.textContent.trim());
    record('作答后展示正确答案', correctAns.length > 0, `答案 ${correctAns}`);

    // 3. 收藏持久化
    await page.click('#favBtn');
    const favCount = await page.evaluate(() => JSON.parse(localStorage.getItem('cquiz_v16')).favorites.length);
    record('收藏写入 localStorage', favCount === 1, `favorites=${favCount}`);

    // 4. 全局搜索
    await page.click('[data-action="goBack"]');
    await page.waitForFunction(() => document.querySelector('.page.active')?.id === 'page-home', { timeout: 3000 });
    await page.type('#searchInput', '函数');
    await page.waitForFunction(() => document.getElementById('searchResultsList').children.length > 0, { timeout: 3000 });
    const searchN = await page.evaluate(() => document.getElementById('searchResultsList').children.length);
    record('全局搜索出结果', searchN > 0, `${searchN} 条`);
    await page.click('[data-action="hideSearchResults"]');
    await page.waitForFunction(() => document.getElementById('searchResults').classList.contains('is-hidden'), { timeout: 2000 });

    // 5. 大题分层：默认「有参考答案」，「仅自评」分区含徽标与分页
    await page.click('[data-action="switchPage"][data-page="big"]');
    await page.waitForFunction(() => document.getElementById('bigList').children.length > 0, { timeout: 5000 });
    const bigCounts = await page.evaluate(() => ({
      answered: window.CQ_BANK.bigWithAnswer().length,
      self: window.CQ_BANK.bigWithoutAnswer().length,
    }));
    record('大题分层计数 28 / 721', bigCounts.answered === 28 && bigCounts.self === 721, JSON.stringify(bigCounts));
    await domClick(page, '[data-action="setBigView"][data-view="self"]');
    await page.waitForFunction(() => document.querySelector('#bigList .tag-warn'), { timeout: 3000 });
    record('仅自评分区含缺答案徽标', true);
    const pager1 = await page.$eval('.pager-info', el => el.textContent);
    record('仅自评大题列表含分页器', /第 1 \//.test(pager1), pager1);
    const nextBtn = await page.evaluateHandle(() => [...document.querySelectorAll('.pager-btn')].find(b => b.textContent.includes('下一页')));
    await nextBtn.asElement().click();
    await page.waitForFunction(() => /第 2 \//.test(document.querySelector('.pager-info')?.textContent || ''), { timeout: 3000 });
    const pager2 = await page.$eval('.pager-info', el => el.textContent);
    record('大题翻到第 2 页', /第 2 \//.test(pager2), pager2);

    // 5b. 选择题去重视图默认开启，重复签名台账保留
    const dedupInfo = await page.evaluate(() => ({
      raw: window.CQ_BANK.allChoice().length,
      dedup: window.CQ_BANK.deduplicatedChoice().length,
      groups: window.CQ_BANK.duplicateGroups().length,
    }));
    record('去重视图生效且台账 20 组', dedupInfo.dedup < dedupInfo.raw && dedupInfo.groups === 20, JSON.stringify(dedupInfo));

    // 6. 知识点 Markdown 表格
    await domClick(page, '[data-action="switchPage"][data-page="knowledge"]');
    await page.waitForFunction(() => document.getElementById('knowledgeList').children.length > 0, { timeout: 5000 });
    const tableId = await page.evaluate(() => {
      const k = window.CQ_BANK.registry.knowledge.find(x => (x.content || '').includes('|'));
      return k ? String(k.id) : null;
    });
    if (tableId) {
      const clicked = await page.evaluate((id) => {
        const el = document.querySelector(`[data-action="openKnowledge"][data-id="${id}"]`);
        if (!el) return false;
        el.click();
        return true;
      }, tableId);
      if (!clicked) throw new Error('未找到知识点条目 ' + tableId);
      await page.waitForFunction(() => document.getElementById('knowledgeDetailContent').innerHTML.includes('md-table'), { timeout: 3000 });
      record('知识点表格转 HTML', true);
    } else {
      record('知识点表格转 HTML', false, '未找到含表样本');
    }

    // 6b. 套卷规范化：进入套卷详情，共享 ID 引用全部解析为可渲染选择题/大题卡片
    await domClick(page, '[data-action="switchPage"][data-page="papers"]');
    await page.waitForFunction(() => document.getElementById('papersList').children.length > 0, { timeout: 5000 });
    await domClick(page, '#papersList .paper-item');
    await page.waitForFunction(() => document.querySelector('.page.active')?.id === 'page-paperDetail', { timeout: 3000 });
    const paperDetail = await page.evaluate(() => ({
      qBtns: document.querySelectorAll('#paperDetailContent .q-num-btn').length,
      bigCards: document.querySelectorAll('#paperDetailContent .big-item').length,
    }));
    record('套卷详情题目/大题引用解析渲染', paperDetail.qBtns > 0, JSON.stringify(paperDetail));

    // 7. 反馈弹窗
    await domClick(page, '[data-action="switchPage"][data-page="mine"]');
    await page.waitForFunction(() => document.querySelector('.page.active')?.id === 'page-mine', { timeout: 3000 });
    await domClick(page, '[data-action="openFeedback"][data-kind="general"]');
    const fbVisible = await page.$eval('#feedbackModal', el => el.classList.contains('show'));
    record('反馈弹窗打开', fbVisible);
    await domClick(page, '[data-action="setFeedbackIssue"][data-issue="题干有误"]');
    const issueActive = await page.$eval('[data-issue="题干有误"]', el => el.classList.contains('active'));
    record('反馈问题类型切换', issueActive);
    // 复制到剪贴板依赖浏览器权限，无头环境不稳定；复制文案逻辑由 jsdom 集成测试覆盖
    await domClick(page, '[data-action="hideFeedback"]');
    record('反馈弹窗关闭', await page.$eval('#feedbackModal', el => el.classList.contains('is-hidden')));

    // 8. 导出备份（Blob/anchor 路径；原生壳走 Filesystem/Share 桥，见 NATIVE-BRIDGE.md）
    let exportOk = true;
    try { await domClick(page, '[data-action="exportData"]'); } catch { exportOk = false; }
    record('导出备份未抛页面错误', exportOk && pageErrors.length === 0);

    // 8b. 文件选择器真实导入（端到端：选择本地 JSON → 读取 → 合并入本地记录）
    const sampleId = await page.evaluate(() => String(window.CQ_BANK.allChoice()[0].id));
    const snapshot = {
      app: 'computelevelTWOC', schema: 16, exportedAt: new Date().toISOString(),
      answered: { [sampleId]: { selected: 'A', correct: true, firstCorrect: true, count: 1, time: Date.now() } },
      wrongs: [], favorites: [sampleId],
    };
    const tmpFile = path.join(os.tmpdir(), `cq-import-${Date.now()}.json`);
    fs.writeFileSync(tmpFile, JSON.stringify(snapshot));
    await domClick(page, '[data-action="importData"]');
    const fileInput = await page.$('#importFile');
    if (!fileInput) throw new Error('未找到导入文件输入框 #importFile');
    await fileInput.uploadFile(tmpFile);
    await page.waitForFunction((id) => {
      const s = JSON.parse(localStorage.getItem('cquiz_v16') || '{}');
      return Array.isArray(s.favorites) && s.favorites.includes(id) && s.answered && s.answered[id];
    }, { timeout: 3000 }, sampleId);
    const imported = await page.evaluate((id) => {
      const s = JSON.parse(localStorage.getItem('cquiz_v16'));
      return !!(s.favorites.includes(id) && s.answered[id]);
    }, sampleId);
    record('文件选择器导入合并到本地记录', imported);
    fs.unlinkSync(tmpFile);

    // 9. 模拟考试
    await domClick(page, '[data-action="switchPage"][data-page="home"]');
    await page.waitForFunction(() => document.querySelector('.page.active')?.id === 'page-home', { timeout: 3000 });
    await domClick(page, '[data-action="startMockExam"]');
    await page.waitForFunction(() => document.querySelector('.page.active')?.id === 'page-quiz', { timeout: 8000 });
    record('模拟考试进入答题页', (await activePage(page)) === 'page-quiz');

    // 10. 离线缓存命中
    await page.waitForFunction(() => 'serviceWorker' in navigator && navigator.serviceWorker.controller, { timeout: 5000 });
    const cdp = await page.createCDPSession();
    await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('sbTotal')?.textContent === '7442', { timeout: 5000 });
    record('断网重载仍由缓存渲染', true);
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

    // 11. 390px 窄屏无横向溢出
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
    await sleep(200);
    const overflow = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    record('390px 无横向溢出', overflow.scroll <= overflow.client + 2, `scroll=${overflow.scroll} client=${overflow.client}`);

    record('无未捕获页面错误', pageErrors.length === 0, pageErrors.join('; '));
    record('无 console error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join('; '));
  } finally {
    await browser.close();
    server.close();
  }

  const failed = results.filter(r => !r.ok);
  console.log(`\nE2E 汇总：${results.length - failed.length}/${results.length} 通过`);
  if (failed.length) {
    console.error('失败项：' + failed.map(f => f.name).join('、'));
    process.exit(1);
  }
}

main().catch((err) => { console.error('E2E 执行异常：', err); process.exit(1); });
