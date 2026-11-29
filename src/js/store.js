/**
 * store.js — 进度/错题/收藏持久化（纯逻辑 + 可注入存储适配器，便于 Node 测试）。
 *
 * 存储键从基线 cquiz_v15 迁移到 cquiz_v16：读取时先尝试新键，缺省回退旧键，
 * 合并后落新键。所有写入经过类型与去重清洗，避免脏数据污染状态。
 */
'use strict';

const CURRENT_KEY = 'cquiz_v16';
const LEGACY_KEY = 'cquiz_v15';
const SCHEMA_VERSION = 16;

/** 本地时区日期键 YYYY-MM-DD，用于今日计数与连续打卡判定。 */
function dateKey(d) {
  const n = d instanceof Date ? d : new Date(Number(d) || Date.now());
  const y = n.getFullYear();
  const m = String(n.getMonth() + 1).padStart(2, '0');
  const day = String(n.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function offsetDateKey(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return dateKey(d);
}

function createStore(adapter) {
  const mem = adapter || memoryAdapter();
  let state = freshState();

  function freshState() {
    return {
      schema: SCHEMA_VERSION, answered: {}, wrongs: [], favorites: [],
      todayDate: '', todayCount: 0, streakDays: 0, lastAnswerDate: '',
    };
  }

  function memoryAdapter() {
    const bag = {};
    return {
      getItem: k => (k in bag ? bag[k] : null),
      setItem: (k, v) => { bag[k] = String(v); },
      removeItem: k => { delete bag[k]; },
    };
  }

  function normalizeAnswerEntry(value) {
    if (value && typeof value === 'object') {
      return {
        selected: typeof value.selected === 'string' ? value.selected : null,
        correct: !!value.correct,
        firstCorrect: value.firstCorrect === undefined ? !!value.correct : !!value.firstCorrect,
        count: Number(value.count) || 1,
        time: Number(value.time) || Date.now(),
      };
    }
    return { selected: null, correct: !!value, firstCorrect: !!value, count: 1, time: Date.now() };
  }

  function sanitize(raw) {
    const out = freshState();
    if (!raw || typeof raw !== 'object') return out;
    if (raw.answered && typeof raw.answered === 'object') {
      for (const [id, val] of Object.entries(raw.answered)) {
        out.answered[String(id)] = normalizeAnswerEntry(val);
      }
    }
    const list = (arr) => {
      if (!Array.isArray(arr)) return [];
      return [...new Set(arr.map(x => String(x)))].filter(x => x !== '');
    };
    out.wrongs = list(raw.wrongs);
    out.favorites = list(raw.favorites);
    const dateStr = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : '';
    const nonNegInt = v => Math.max(0, Math.floor(Number(v) || 0));
    out.todayDate = dateStr(raw.todayDate);
    out.todayCount = nonNegInt(raw.todayCount);
    out.streakDays = nonNegInt(raw.streakDays);
    out.lastAnswerDate = dateStr(raw.lastAnswerDate);
    return out;
  }

  function load() {
    let parsed = null;
    let migrated = false;
    try {
      const cur = mem.getItem(CURRENT_KEY);
      if (cur) parsed = JSON.parse(cur);
      else {
        const legacy = mem.getItem(LEGACY_KEY);
        if (legacy) { parsed = JSON.parse(legacy); migrated = true; }
      }
    } catch {
      parsed = null; // 损坏快照：回退空状态，不抛断应用
    }
    state = sanitize(parsed);
    // 跨天加载：今日计数按本地日期过期清零；连续天数的增减在下一次首次作答时按
    // lastAnswerDate 判定。断档多日（最近作答早于昨天）时，旧连续天数已失效，加载即清零。
    const today = dateKey(new Date());
    const yesterday = offsetDateKey(-1);
    let dirty = false;
    if (state.todayDate !== today) {
      state.todayDate = today;
      state.todayCount = 0;
      dirty = true;
    }
    if (state.lastAnswerDate && state.lastAnswerDate !== today && state.lastAnswerDate !== yesterday) {
      state.streakDays = 0;
      dirty = true;
    }
    if (migrated || dirty) save(); // 旧键迁移或统计过期回写一次
    return state;
  }

  function save() {
    try {
      mem.setItem(CURRENT_KEY, JSON.stringify(state));
    } catch {
      // 存储配额已满等异常：保留内存状态，调用方可提示用户
    }
    return state;
  }

  /**
   * 记录一次作答。
   * @param {string|number} id 题目 id
   * @param {{selected?:string, correct:boolean}} answer 所选字母与判定
   */
  function recordAnswer(id, answer) {
    const key = String(id);
    const correct = typeof answer === 'boolean' ? answer : !!(answer && answer.correct);
    const selected = typeof answer === 'object' && answer ? answer.selected : null;
    const prev = state.answered[key];
    const firstAnswer = !prev;
    state.answered[key] = {
      selected: (answer && answer.selected) || (prev && prev.selected) || null,
      correct,
      firstCorrect: prev ? prev.firstCorrect : correct,
      count: (prev && prev.count ? prev.count : 0) + 1,
      time: Date.now(),
    };
    if (correct) {
      state.wrongs = state.wrongs.filter(x => x !== key);
    } else if (!state.wrongs.includes(key)) {
      state.wrongs.push(key);
    }
    // 仅首次作答计入今日计数与连续打卡；同日重复作答不增。
    if (firstAnswer) {
      const today = dateKey(new Date());
      if (state.todayDate !== today) {
        state.todayDate = today;
        state.todayCount = 0;
      }
      state.todayCount += 1;
      if (state.lastAnswerDate !== today) {
        state.streakDays = state.lastAnswerDate === offsetDateKey(-1)
          ? state.streakDays + 1
          : 1;
        state.lastAnswerDate = today;
      }
    }
    save();
    return state;
  }

  function toggleFavorite(id) {
    const key = String(id);
    const idx = state.favorites.indexOf(key);
    if (idx === -1) state.favorites.push(key);
    else state.favorites.splice(idx, 1);
    save();
    return idx === -1;
  }

  function isFavorite(id) { return state.favorites.includes(String(id)); }
  function isWrong(id) { return state.wrongs.includes(String(id)); }

  function removeWrong(id) {
    const key = String(id);
    state.wrongs = state.wrongs.filter(x => x !== key);
    save();
  }

  function clearAll() {
    state = freshState();
    try { mem.removeItem(CURRENT_KEY); } catch { /* noop */ }
    try { mem.removeItem(LEGACY_KEY); } catch { /* noop */ }
    return state;
  }

  /** 导出可分享快照（不含任何个人身份信息）。 */
  function exportSnapshot() {
    return {
      app: 'computelevelTWOC',
      schema: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      answered: state.answered,
      wrongs: state.wrongs,
      favorites: state.favorites,
      todayDate: state.todayDate,
      todayCount: state.todayCount,
      streakDays: state.streakDays,
      lastAnswerDate: state.lastAnswerDate,
    };
  }

  /**
   * 导入快照并合并。返回 { imported, skipped, merged }。
   * 仅接受本应用导出的结构；非法条目跳过而非整体拒绝。
   */
  function importSnapshot(snapshot) {
    const result = { imported: 0, skipped: 0, merged: false };
    if (!snapshot || typeof snapshot !== 'object') { result.skipped++; return result; }
    const clean = sanitize(snapshot);
    if (!clean.wrongs.length && !clean.favorites.length && !Object.keys(clean.answered).length) {
      result.skipped++;
      return result;
    }
    for (const [id, val] of Object.entries(clean.answered)) {
      const prev = state.answered[id];
      if (prev) {
        // 冲突合并：保留首次答对记录；作答次数累加；正确状态取并集；时间取最近
        state.answered[id] = {
          selected: prev.selected || val.selected || null,
          correct: prev.correct || val.correct,
          firstCorrect: prev.firstCorrect || val.firstCorrect,
          count: (prev.count || 0) + (val.count || 0),
          time: Math.max(prev.time || 0, val.time || 0),
        };
      } else {
        state.answered[id] = val;
      }
      result.imported++;
    }
    for (const id of clean.wrongs) {
      if (!state.wrongs.includes(id)) state.wrongs.push(id);
      result.imported++;
    }
    for (const id of clean.favorites) {
      if (!state.favorites.includes(id)) state.favorites.push(id);
      result.imported++;
    }
    // 统计字段合并：连续天数取并集最大值；今日计数仅在同日快照间取大；
    // 最近作答日期取较新者；今日日期不被过期快照回写。
    if (clean.todayDate && clean.todayDate === state.todayDate && clean.todayCount > state.todayCount) {
      state.todayCount = clean.todayCount;
    } else if (!state.todayDate) {
      state.todayDate = clean.todayDate;
      state.todayCount = clean.todayCount;
    }
    if (clean.streakDays > state.streakDays) state.streakDays = clean.streakDays;
    if (clean.lastAnswerDate > state.lastAnswerDate) state.lastAnswerDate = clean.lastAnswerDate;
    result.merged = true;
    // 回写合并后快照计数与集合，供 UI 提示使用（均为本地记录，不含身份字段）。
    result.answered = Object.keys(state.answered).length;
    result.wrongs = state.wrongs;
    result.favorites = state.favorites;
    save();
    return result;
  }

  return {
    load, save, recordAnswer, toggleFavorite, isFavorite, isWrong, removeWrong,
    clearAll, exportSnapshot, importSnapshot,
    get state() { return state; },
    get records() { return state.answered; },
    get wrongs() { return state.wrongs; },
    get favorites() { return state.favorites; },
    keys: { current: CURRENT_KEY, legacy: LEGACY_KEY },
  };
}

if (typeof window !== 'undefined') window.CQ_STORE_FACTORY = createStore;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createStore, CURRENT_KEY, LEGACY_KEY, SCHEMA_VERSION, dateKey };
}
