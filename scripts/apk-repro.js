'use strict';
/**
 * apk-repro.js — debug APK 可复现性内容级比对（第五轮）。
 *
 * 口径（与独立评审 R4 结论一致）：
 *  - 不宣称整包字节一致：debug 包的 ZIP 时间戳、对齐、签名块/清单元数据非确定，
 *    整包 sha256 与体积在两次构建间允许不同。
 *  - 内容成员可复现性以「解压后成员名集合 + 成员解压内容 sha256」为准；
 *    签名材料（META-INF/*.RSA/.SF/.MF）不计入内容成员比对。
 *
 * 用法：
 *   node scripts/apk-repro.js <apkA> [apkB]
 * 仅给一个包时只枚举成员与整包哈希，不做跨包比对。
 * 结果写入 artifacts/reports/apk-repro-round5.json。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ART = process.env.CQ_ARTIFACTS || path.resolve(ROOT, '..', '..', 'artifacts');
const REPORT_DIR = path.join(ART, 'reports');
fs.mkdirSync(REPORT_DIR, { recursive: true });

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function extractApk(apk) {
  const tag = crypto.createHash('sha256').update(apk + String(fs.statSync(apk).mtimeMs)).digest('hex').slice(0, 10);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `apk-repro-${tag}-`));
  const r = spawnSync('unzip', ['-q', '-o', apk, '-d', dir], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`unzip 失败 ${apk}: ${r.stderr || r.stdout}`);
  return dir;
}

function walk(dir, base, out) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = path.relative(base, full).split(path.sep).join('/');
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, base, out);
    else out[rel] = { size: st.size, sha256: sha256File(full) };
  }
}

function classify(rel) {
  if (/^META-INF\/.*\.(RSA|SF|MF)$/i.test(rel)) return 'signature';
  if (/^classes.*\.dex$/i.test(rel)) return 'dex';
  if (rel === 'AndroidManifest.xml' || rel === 'resources.arsc') return 'manifest-arsc';
  if (rel.startsWith('assets/')) return 'assets';
  return 'other';
}

function membersOf(apk) {
  const dir = extractApk(apk);
  const members = {};
  walk(dir, dir, members);
  fs.rmSync(dir, { recursive: true, force: true });
  const byCategory = {};
  for (const rel of Object.keys(members)) {
    const c = classify(rel);
    (byCategory[c] = byCategory[c] || []).push(rel);
  }
  return {
    sizeBytes: fs.statSync(apk).size,
    sha256: sha256File(apk),
    memberCount: Object.keys(members).length,
    members,
    byCategory,
  };
}

function compare(a, b) {
  const aNames = new Set(Object.keys(a.members));
  const bNames = new Set(Object.keys(b.members));
  const added = [...bNames].filter(n => !aNames.has(n));
  const removed = [...aNames].filter(n => !bNames.has(n));
  const matched = [];
  const mismatched = [];
  for (const n of aNames) {
    if (!bNames.has(n)) continue;
    if (a.members[n].sha256 === b.members[n].sha256) matched.push(n);
    else mismatched.push({ member: n, category: classify(n), a: a.members[n], b: b.members[n] });
  }
  // 内容成员：排除签名材料；dex/manifest-arsc/assets/other 都纳入内容级判定
  const contentMismatch = mismatched.filter(m => m.category !== 'signature');
  return { added, removed, matchedCount: matched.length, mismatched, contentMismatch };
}

function main() {
  const apkA = process.argv[2];
  const apkB = process.argv[3];
  if (!apkA) { console.error('用法: node scripts/apk-repro.js <apkA> [apkB]'); process.exit(1); }

  const A = membersOf(apkA);
  const report = {
    generatedAt: new Date().toISOString(),
    scope: 'debug 构建；未生成 release/AAB，未创建发布 keystore，未在真机/模拟器安装',
    determinism: {
      wholePackageBytesDeterministic: false,
      note: '整包 debug 字节非确定：ZIP 时间戳、对齐与签名块元数据在两次构建间会变化，故不宣称整包 sha256/体积一致；可复现性以下列解压后内容成员为准。',
    },
    apkA: { file: path.basename(apkA), sizeBytes: A.sizeBytes, sha256: A.sha256, memberCount: A.memberCount, categoryCounts: Object.fromEntries(Object.entries(A.byCategory).map(([k, v]) => [k, v.length])) },
  };

  if (apkB) {
    const B = membersOf(apkB);
    const cmp = compare(A, B);
    report.apkB = { file: path.basename(apkB), sizeBytes: B.sizeBytes, sha256: B.sha256, memberCount: B.memberCount };
    report.comparison = {
      memberSet: { added: cmp.added, removed: cmp.removed },
      matchedMembers: cmp.matchedCount,
      mismatchedMembers: cmp.mismatched,
      contentMemberMismatchCount: cmp.contentMismatch.length,
      signatureEntriesExcluded: (A.byCategory.signature || []).length,
    };
    report.contentMembersReproducible = cmp.added.length === 0 && cmp.removed.length === 0 && cmp.contentMismatch.length === 0;
    report.verdict = report.contentMembersReproducible
      ? '两次构建的非签名内容成员名集合一致、解压内容哈希一致；整包字节因 debug 元数据非确定（不宣称字节一致）。'
      : '存在内容成员不一致，需逐项核查（见 contentMismatch）。';
  } else {
    report.contentMembersReproducible = null;
    report.verdict = '仅枚举单个包，未做跨包内容级比对。';
  }

  fs.writeFileSync(path.join(REPORT_DIR, 'apk-repro-round5.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    apkA: report.apkA,
    apkB: report.apkB || null,
    contentMembersReproducible: report.contentMembersReproducible,
    verdict: report.verdict,
  }, null, 2));
  if (apkB && !report.contentMembersReproducible) process.exit(1);
}

main();
