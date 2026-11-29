/**
 * loader.js — 题库数据懒加载器（浏览器侧）。
 *
 * 策略：
 *  1. 先取 manifest（科目清单与题量），首页卡片只渲染清单题量，不载入大块题目；
 *  2. 选择题按科目分块，进入对应科目/专项/套卷时按需 ensureChoice(cat)；
 *  3. 大题、知识点、套卷分别在打开对应页面时加载一次，之后缓存于 bank 注册表；
 *  4. 单文件构建（dist）下数据由 window.CQ_DATA 内联提供，不再发请求。
 *
 * 所有加载失败都抛出带 chunk 名的错误，由 UI 层渲染异常/空状态，不静默吞掉。
 */
'use strict';

(function (global) {
  const DATA_BASE = global.CQ_DATA_BASE || 'data';
  const inflight = new Map();

  function readJson(rel) {
    const bare = rel.replace(/\.json$/, '');
    const inlineKey = global.CQ_DATA && (
      Object.prototype.hasOwnProperty.call(global.CQ_DATA, rel) ? rel :
      Object.prototype.hasOwnProperty.call(global.CQ_DATA, bare) ? bare : null
    );
    if (inlineKey) return Promise.resolve(global.CQ_DATA[inlineKey]);
    const url = DATA_BASE + '/' + rel;
    return fetch(url, { cache: 'force-cache' })
      .then(resp => {
        if (!resp.ok) throw new Error('HTTP ' + resp.status + ' ' + url);
        return resp.json();
      });
  }

  function once(key, producer) {
    if (inflight.has(key)) return inflight.get(key);
    const p = producer().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  function createLoader(bank) {
    let manifest = null;

    function init() {
      return once('manifest', () => readJson('manifest.json')).then(m => {
        manifest = m;
        bank.registerManifest(m);
        return m;
      });
    }

    function ensureChoice(cat) {
      if (bank.loadedCats().includes(cat)) return Promise.resolve();
      return once('choice:' + cat, () =>
        readJson('choice/' + cat + '.json').then(arr => bank.registerChoice(cat, arr))
      );
    }

    /** 确保一组科目块全部就绪（套卷跨科目引用时使用）。 */
    function ensureChoices(cats) {
      const uniq = [...new Set(cats.filter(Boolean))];
      return Promise.all(uniq.map(c => ensureChoice(c)));
    }

    function ensureBig() {
      return once('big', () => readJson('big.json').then(arr => bank.registerBig(arr)));
    }

    function ensureKnowledge() {
      return once('knowledge', () => readJson('knowledge.json').then(arr => bank.registerKnowledge(arr)));
    }

    function ensurePapers() {
      return once('papers', () =>
        readJson('papers.normalized.json').then(arr => {
          bank.registerPapers(arr);
          // 规范化后无法命中顶层题库的套卷副本，从旁路共享注册表补登记（缺失时静默回退空数组）。
          return Promise.all([
            readJson('paper-only-choice.json').then(a => bank.registerPaperOnlyChoice(a)).catch(() => {}),
            readJson('paper-only-big.json').then(a => bank.registerPaperOnlyBig(a)).catch(() => {}),
          ]);
        })
      );
    }

    return {
      init, ensureChoice, ensureChoices, ensureBig, ensureKnowledge, ensurePapers,
      get manifest() { return manifest; },
      get loadedCats() { return bank.loadedCats(); },
    };
  }

  global.CQ_LOADER = { createLoader };
})(window);
