// exp-round2.mjs — Eksperimen ronde perbaikan Token Radar akun 2.
// Ditulis dari nol dari docs/spec.md (§3 model, §3.5 validasi, §3.6 conformal).
// TIDAK mengimpor lib/ repo dan TIDAK menyalin verify/bench-independent.mjs;
// struktur, nama, dan komentar di sini dibuat sendiri, protokol OOF-nya sama:
//   training 128 baris (mcap_usd>0, tvl_usd>0), urut slug, fold = index % 5,
//   target y = log10(mcap/TVL), metrik Spearman / MdAPE rasio / R2 log / cakupan.
// Node 22 stdlib-only. Tanpa Math.random / Date.now.
// Pemakaian: node exp-round2.mjs <path-snapshot.json>
import { readFileSync } from "node:fs";

const SNAP_PATH = process.argv[2];
if (!SNAP_PATH) { console.error("usage: node exp-round2.mjs <snapshot.json>"); process.exit(2); }
const REF_DATE = "2026-11-14"; // as_of snapshot; satu-satunya tanggal acuan
const snap = JSON.parse(readFileSync(SNAP_PATH, "utf8"));
const all = [...snap.protocols].sort((a, b) => a.slug.localeCompare(b.slug));
const WATCHLIST = [...snap.watchlist].sort();

// ---------------- statistik dasar ----------------
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const sdev = (xs) => {
  if (xs.length < 2) return 1;
  const m = avg(xs);
  const v = xs.reduce((a, b) => a + (b - m) * (b - m), 0) / (xs.length - 1);
  return Math.sqrt(v) || 1;
};
// persentil interpolasi linear (definisi yang sama dipakai di mana-mana)
function quantile(sorted, p) {
  if (!sorted.length) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
function avgRanks(xs) {
  const ord = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const r = new Array(xs.length);
  let i = 0;
  while (i < ord.length) {
    let j = i;
    while (j + 1 < ord.length && ord[j + 1][0] === ord[i][0]) j++;
    const mid = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[ord[k][1]] = mid;
    i = j + 1;
  }
  return r;
}
const corrPearson = (a, b) => {
  const ma = avg(a), mb = avg(b);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
};
const spearman = (a, b) => corrPearson(avgRanks(a), avgRanks(b));
function mdapeRatio(predLog, yLog) {
  const errs = predLog.map((p, i) => Math.abs(10 ** p - 10 ** yLog[i]) / 10 ** yLog[i]);
  return quantile([...errs].sort((a, b) => a - b), 0.5);
}
function rSquared(pred, actual) {
  const m = avg(actual);
  const tot = actual.reduce((a, y) => a + (y - m) ** 2, 0);
  const res = actual.reduce((a, y, i) => a + (y - pred[i]) ** 2, 0);
  return 1 - res / tot;
}
function ageInDays(p) {
  if (!p.listed_at) return null;
  const ms = Date.parse(REF_DATE + "T00:00:00Z") - Date.parse(p.listed_at + "T00:00:00Z");
  return Math.max(0, Math.floor(ms / 86400000));
}

// ---------------- training set ----------------
const rows = [];       // {p, y, logTvl}
const dropped = [];
for (const p of all) {
  if (p.mcap_usd === null || p.mcap_usd === undefined) continue;
  if (!(p.mcap_usd > 0) || !(p.tvl_usd > 0)) { dropped.push(p.slug); continue; }
  rows.push({ p, y: Math.log10(p.mcap_usd / p.tvl_usd), logTvl: Math.log10(p.tvl_usd) });
}
rows.sort((a, b) => a.p.slug.localeCompare(b.p.slug));
dropped.sort();
const Y = rows.map((r) => r.y);
const ySorted = [...Y].sort((a, b) => a - b);
console.log(`== training == n=${rows.length} dibuang=${dropped.length} [${dropped.join(",")}]`);
console.log(`y: median=${quantile(ySorted, 0.5).toFixed(3)} mean=${avg(Y).toFixed(3)} min=${Math.min(...Y).toFixed(3)} max=${Math.max(...Y).toFixed(3)}`);

// ---------------- fitur spec §3.4 ----------------
const SHARE_CHAINS = ["Ethereum", "Solana", "Base", "Arbitrum", "Sui"];
// Statistik yang hanya boleh dihitung dari fold-train (no leakage).
function learnFoldStats(foldRows) {
  const chgVals = foldRows.map((r) => r.p.change_7d ?? 0).sort((a, b) => a - b);
  const ageVals = foldRows.map((r) => ageInDays(r.p)).filter((a) => a !== null).sort((a, b) => a - b);
  const cats = [...new Set(foldRows.map((r) => r.p.category ?? "null"))].sort().filter((c) => c !== "null");
  return { chgP5: quantile(chgVals, 0.05), chgP95: quantile(chgVals, 0.95), medAge: quantile(ageVals, 0.5), cats };
}
// 11 fitur kontinu (F1..F11) + dummy kategori (F12+). Dipakai k-NN (rank/z)
// dan — tanpa dummy kategori — dipakai OLS fitur-lengkap varian (b).
function contFeatures(p, st) {
  const lt = Math.log10(p.tvl_usd);
  const nCh = Math.min(12, Math.max(1, p.chains.length));
  const chg = p.change_7d === null ? 0 : Math.min(st.chgP95, Math.max(st.chgP5, p.change_7d));
  const age = ageInDays(p);
  return [
    lt, lt * lt, 1 / nCh, nCh,
    ...SHARE_CHAINS.map((c) => (p.chains.includes(c) ? 1 : 0)),
    chg, Math.log10(1 + (age === null ? st.medAge : age)),
  ];
}
function fullFeatures(p, st) {
  const f = contFeatures(p, st);
  for (const c of st.cats) f.push(p.category === c ? 1 : 0);
  f.push(p.category === null || !st.cats.includes(p.category) ? 1 : 0);
  return f;
}
// Rank-normalisasi (percentile rank dalam fold-train, lalu z-score) utk k-NN.
function rankZStats(foldRows, st) {
  const raw = foldRows.map((r) => contFeatures(r.p, st));
  const rm = [], rs = [];
  for (let j = 0; j < 11; j++) {
    const col = raw.map((f) => f[j]).sort((a, b) => a - b);
    const rk = raw.map((f) => {
      let le = 0;
      for (const v of col) if (v <= f[j]) le++;
      return le / col.length;
    });
    rm.push(avg(rk)); rs.push(sdev(rk));
  }
  return { raw, rm, rs };
}
function toZVector(p, st, rz) {
  const raw = contFeatures(p, st);
  const z = [];
  for (let j = 0; j < 11; j++) {
    const col = rz.raw.map((f) => f[j]).sort((a, b) => a - b);
    let le = 0;
    for (const v of col) if (v <= raw[j]) le++;
    z.push((le / col.length - rz.rm[j]) / rz.rs[j]);
  }
  for (let j = 11; j < fullFeatures(p, st).length; j++) {
    // dummy kategori tetap 0/1 (tanpa rank/z)
    z.push(fullFeatures(p, st)[j]);
  }
  return z;
}
// Bobot jarak k-NN (spec §3.3). Skala global tak berpengaruh karena h diskalakan
// dengan median jarak yang sama, jadi bobot mentah dipakai apa adanya.
const KNN_W = [1.5, 1.5, 1.0, 0.75, 0.5, 0.5, 0.5, 0.5, 0.5, 1.0, 1.0];
function knnDist(a, b) {
  let s = 0;
  for (let j = 0; j < 11; j++) s += KNN_W[j] * (a[j] - b[j]) ** 2;
  for (let j = 11; j < a.length; j++) s += 0.5 * (a[j] - b[j]) ** 2;
  return Math.sqrt(s);
}

// ---------------- shrinkage hierarkis (§3.2) ----------------
function groupMeans(foldRows, keyFn) {
  const acc = new Map();
  for (const r of foldRows) {
    const k = keyFn(r);
    if (!acc.has(k)) acc.set(k, []);
    acc.get(k).push(r.y);
  }
  const out = new Map();
  for (const [k, v] of acc) out.set(k, { n: v.length, m: avg(v) });
  return out;
}
function fitShrinkage(foldRows, k) {
  return {
    global: avg(foldRows.map((r) => r.y)), k,
    byCat: groupMeans(foldRows, (r) => r.p.category ?? "null"),
    byEco: groupMeans(foldRows, (r) => r.p.chains[0] ?? "null"),
    lo: Math.min(...foldRows.map((r) => r.y)),
    hi: Math.max(...foldRows.map((r) => r.y)),
  };
}
function shrunkMean(g, global, k) {
  if (!g || g.n < 3) return global; // kelompok kecil -> prior global penuh
  return (g.n / (g.n + k)) * g.m + (k / (g.n + k)) * global;
}
function basePredict(p, mdl) {
  return 0.6 * shrunkMean(mdl.byCat.get(p.category ?? "null"), mdl.global, mdl.k)
    + 0.4 * shrunkMean(mdl.byEco.get(p.chains[0] ?? "null"), mdl.global, mdl.k);
}
const clipPred = (v, mdl) => Math.min(mdl.hi + 0.5, Math.max(mdl.lo - 0.5, v));

// ---------------- k-NN residual (§3.3) ----------------
function fitBandwidth(trainZ, k) {
  const kth = [];
  for (let i = 0; i < trainZ.length; i++) {
    const ds = [];
    for (let j = 0; j < trainZ.length; j++) if (i !== j) ds.push(knnDist(trainZ[i], trainZ[j]));
    ds.sort((a, b) => a - b);
    kth.push(ds[Math.min(k - 1, ds.length - 1)] ?? 1);
  }
  const h = quantile([...kth].sort((a, b) => a - b), 0.5);
  return h > 0 ? h : 1e-6;
}
function knnResidual(z, trainZ, resids, k, h) {
  const scored = trainZ.map((tz, j) => [knnDist(z, tz), resids[j]]);
  scored.sort((a, b) => a[0] - b[0]);
  let num = 0, den = 0;
  for (const [d, r] of scored.slice(0, k)) {
    const w = Math.exp(-((d / h) ** 2));
    num += w * r; den += w;
  }
  return den === 0 ? 0 : num / den;
}

// ---------------- OLS via normal equations + eliminasi Gauss ----------------
// X: matriks n x m (kolom pertama harus 1 = intercept, disiapkan pemanggil).
// Mengembalikan koefisien beta. Deterministik; partial pivoting; bila pivot
// < 1e-12, diagonal diganjal 1e-8 (dicatat di stdout) agar tetap terdefinisi.
let ridgeUsed = 0;
function olsFit(X, y) {
  const m = X[0].length;
  const A = Array.from({ length: m }, () => new Array(m).fill(0));
  const b = new Array(m).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let j = 0; j < m; j++) {
      b[j] += X[i][j] * y[i];
      for (let l = 0; l < m; l++) A[j][l] += X[i][j] * X[i][l];
    }
  }
  // eliminasi Gauss dengan partial pivoting
  for (let col = 0; col < m; col++) {
    let piv = col;
    for (let r = col + 1; r < m; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (piv !== col) { [A[col], A[piv]] = [A[piv], A[col]]; [b[col], b[piv]] = [b[piv], b[col]]; }
    if (Math.abs(A[col][col]) < 1e-12) { A[col][col] += 1e-8; ridgeUsed++; }
    for (let r = col + 1; r < m; r++) {
      const f = A[r][col] / A[col][col];
      for (let c = col; c < m; c++) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }
  const beta = new Array(m).fill(0);
  for (let r = m - 1; r >= 0; r--) {
    let s = b[r];
    for (let c = r + 1; c < m; c++) s -= A[r][c] * beta[c];
    beta[r] = s / A[r][r];
  }
  return beta;
}
const olsPredict = (beta, xrow) => beta.reduce((a, bj, j) => a + bj * xrow[j], 0);

// ---------------- conformal per sel (§3.6) ----------------
function cellOf(logTvl, catN, terc) {
  const t = logTvl <= terc[0] ? 0 : logTvl <= terc[1] ? 1 : 2;
  const b = catN < 5 ? 0 : catN <= 14 ? 1 : 2;
  return `${t}:${b}`;
}
function conformalCalibrate(oof) {
  const lts = oof.map((o) => o.logTvl).sort((a, b) => a - b);
  const terc = [quantile(lts, 1 / 3), quantile(lts, 2 / 3)];
  const resid = oof.map((o) => o.y - o.pred);
  const gQ15 = quantile([...resid].sort((a, b) => a - b), 0.15);
  const gQ85 = quantile([...resid].sort((a, b) => a - b), 0.85);
  const byCell = new Map();
  for (const o of oof) {
    const k = cellOf(o.logTvl, o.catN, terc);
    if (!byCell.has(k)) byCell.set(k, []);
    byCell.get(k).push(o.y - o.pred);
  }
  const cells = new Map();
  for (const [k, rs] of byCell) {
    if (rs.length < 10) continue; // sel kecil -> fallback global
    const s = [...rs].sort((a, b) => a - b);
    cells.set(k, { q15: quantile(s, 0.15), q85: quantile(s, 0.85), n: rs.length });
  }
  let bestS = 1.0, bestCov = -1, bestDiff = Infinity;
  for (const s of [0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.2]) {
    let hit = 0;
    for (const o of oof) {
      const c = cells.get(cellOf(o.logTvl, o.catN, terc));
      const lo = (c ? c.q15 : gQ15) * s, hi = (c ? c.q85 : gQ85) * s;
      if (o.y >= o.pred + lo && o.y <= o.pred + hi) hit++;
    }
    const cov = hit / oof.length;
    const d = Math.abs(cov - 0.7);
    if (d < bestDiff - 1e-12 || (Math.abs(d - bestDiff) < 1e-12 && s < bestS)) { bestDiff = d; bestS = s; bestCov = cov; }
  }
  return { s: bestS, coverage: bestCov, nCells: cells.size, terc, gQ15, gQ85 };
}

// ---------------- pipeline OOF umum ----------------
// variant: "shrink-knn" | "shrink-only" | "ols-logtvl" | "ols-full"
// kShrink / kKnn hanya dipakai varian shrinkage.
function runOof(variant, kShrink, kKnn) {
  const n = rows.length;
  const pred = new Array(n).fill(0);
  for (let fold = 0; fold < 5; fold++) {
    const testIdx = [], trIdx = [];
    rows.forEach((_, i) => ((i % 5) === fold ? testIdx : trIdx).push(i));
    const tr = trIdx.map((i) => rows[i]);
    const st = learnFoldStats(tr);
    if (variant === "ols-logtvl") {
      const xs = tr.map((r) => r.logTvl), yy = tr.map((r) => r.y);
      const mx = avg(xs), my = avg(yy);
      let num = 0, den = 0;
      for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (yy[i] - my); den += (xs[i] - mx) ** 2; }
      const slope = den === 0 ? 0 : num / den;
      const intercept = my - slope * mx;
      for (const i of testIdx) pred[i] = intercept + slope * rows[i].logTvl;
      continue;
    }
    if (variant === "ols-full") {
      // fitur: [1, logTVL, logTVL^2, HHI proxy, n_chains, 5 share biner, chg7w, logAge]
      const X = tr.map((r) => [1, ...contFeatures(r.p, st)]);
      const beta = olsFit(X, tr.map((r) => r.y));
      for (const i of testIdx) pred[i] = olsPredict(beta, [1, ...contFeatures(rows[i].p, st)]);
      continue;
    }
    const mdl = fitShrinkage(tr, kShrink);
    const rz = rankZStats(tr, st);
    const trainZ = tr.map((r) => toZVector(r.p, st, rz));
    const resids = tr.map((r) => r.y - basePredict(r.p, mdl));
    const h = variant === "shrink-knn" ? fitBandwidth(trainZ, kKnn) : 1;
    for (const i of testIdx) {
      const r = rows[i];
      let p = basePredict(r.p, mdl);
      if (variant === "shrink-knn") p += knnResidual(toZVector(r.p, st, rz), trainZ, resids, kKnn, h);
      pred[i] = clipPred(p, mdl);
    }
  }
  const catN = new Map();
  for (const r of rows) catN.set(r.p.category ?? "null", (catN.get(r.p.category ?? "null") ?? 0) + 1);
  const oof = rows.map((r, i) => ({ y: r.y, pred: pred[i], logTvl: r.logTvl, catN: catN.get(r.p.category ?? "null") ?? 0 }));
  const conf = conformalCalibrate(oof);
  return {
    variant, pred,
    spearman: spearman(pred, Y),
    mdape: mdapeRatio(pred, Y),
    r2: rSquared(pred, Y),
    coverage: conf.coverage, s: conf.s, nCells: conf.nCells,
    terc: conf.terc, gQ15: conf.gQ15, gQ85: conf.gQ85,
  };
}
const fmt = (r) => `Spearman=${r.spearman.toFixed(3)} MdAPE=${r.mdape.toFixed(3)} R2=${r.r2.toFixed(3)} cov=${r.coverage.toFixed(3)} s=${r.s} sel=${r.nCells}`;

// ---------------- 1) REPRODUKSI round 1 ----------------
console.log("\n== (1) reproduksi round 1: grid shrinkage (base-only, MdAPE) ==");
let bestK = 5, bestMd = Infinity;
const gridK = {};
for (const k of [1, 2, 3, 5, 8, 12, 20, 30]) {
  const r = runOof("shrink-only", k, 9);
  gridK[k] = +r.mdape.toFixed(3);
  if (r.mdape < bestMd - 1e-12) { bestMd = r.mdape; bestK = k; }
}
console.log(`grid k-shrinkage: ${JSON.stringify(gridK)} -> k=${bestK}`);
console.log("== grid k-NN (shrinkage+kNN, MdAPE) ==");
let bestKnn = 9, bestMd2 = Infinity;
const gridKnn = {};
for (const k of [5, 7, 9, 11, 15]) {
  const r = runOof("shrink-knn", bestK, k);
  gridKnn[k] = +r.mdape.toFixed(3);
  if (r.mdape < bestMd2 - 1e-12) { bestMd2 = r.mdape; bestKnn = k; }
}
console.log(`grid k-NN: ${JSON.stringify(gridKnn)} -> k=${bestKnn}`);
// bandwidth h atas training penuh (diagnostik, sama definisinya dengan bench)
{
  const st = learnFoldStats(rows);
  const rz = rankZStats(rows, st);
  const zAll = rows.map((r) => toZVector(r.p, st, rz));
  console.log(`bandwidth h (training penuh, k=${bestKnn}): ${fitBandwidth(zAll, bestKnn).toFixed(3)} (klaim builder 2,754)`);
}
const vRound1 = runOof("shrink-knn", bestK, bestKnn);
const vShrinkOnly = runOof("shrink-only", bestK, 9);
const vLinLog = runOof("ols-logtvl");
console.log(`ROUND1 shrink(k=${bestK})+kNN(k=${bestKnn}): ${fmt(vRound1)}`);
console.log(`KLAIM BUILDER                       : Spearman=0,218 MdAPE=0,904 R2=-0,017 cov=0,695 k=20 knnK=15 s=1,05`);
console.log(`SHRINKAGE SAJA (k=${bestK})           : ${fmt(vShrinkOnly)}`);
console.log(`LINEAR logTVL-only OLS              : ${fmt(vLinLog)}`);
console.log(`KLAIM LINEAR                        : Spearman=0,310 MdAPE=0,857 R2=0,106`);

// ---------------- 2) VARIAN (b): OLS fitur-lengkap ----------------
console.log("\n== (2) varian (b): OLS fitur-lengkap ==");
const vLinFull = runOof("ols-full");
console.log(`OLS FITUR-LENGKAP (12 param)        : ${fmt(vLinFull)}`);
console.log(`ridge/ganjal diagonal dipakai: ${ridgeUsed}x (pivot < 1e-12)`);
{
  // koefisien atas training penuh, untuk dibaca di laporan
  const st = learnFoldStats(rows);
  const X = rows.map((r) => [1, ...contFeatures(r.p, st)]);
  const beta = olsFit(X, Y);
  const names = ["int", "logTVL", "logTVL2", "HHI=1/n", "n_chains", "eth", "sol", "base", "arb", "sui", "chg7w", "logAge"];
  console.log("koefisien (training penuh): " + names.map((n, j) => `${n}=${beta[j].toFixed(3)}`).join("  "));
  console.log(`stats fold-train penuh: chg7 p5=${st.chgP5.toFixed(2)} p95=${st.chgP95.toFixed(2)} medAge=${st.medAge} hari`);
  console.log("CATATAN: snapshot hanya punya 10 field (slug,name,category,chains,tvl_usd,change_7d,mcap_usd,listed_at,gecko_id,symbol).");
  console.log("  TIDAK ada staking/pool2/borrowed/chainTvls -> fitur 'split TVL non-organik' TIDAK tersedia dan TIDAK dipakai.");
}

// ---------------- 3) PEMENANG ----------------
console.log("\n== (3) perbandingan lengkap (kriteria: Spearman, lalu MdAPE, lalu R2) ==");
const allVar = [vRound1, vShrinkOnly, vLinLog, vLinFull];
const rankOrder = [...allVar].sort((a, b) =>
  (b.spearman - a.spearman) || (a.mdape - b.mdape) || (b.r2 - a.r2));
for (const [i, r] of rankOrder.entries()) {
  console.log(`#${i + 1} ${r.variant.padEnd(12)} ${fmt(r)}`);
}
const winner = rankOrder[0];
console.log(`PEMENANG: ${winner.variant} (Spearman tertinggi ${winner.spearman.toFixed(3)}; MdAPE ${winner.mdape.toFixed(3)}; R2 ${winner.r2.toFixed(3)})`);
console.log(`Kalibrasi conformal pemenang: s=${winner.s} coverage=${winner.coverage.toFixed(3)} sel=${winner.nCells} tercile logTVL=[${winner.terc.map((t) => t.toFixed(2)).join(", ")}] q15_global=${winner.gQ15.toFixed(3)} q85_global=${winner.gQ85.toFixed(3)}`);
console.log(`Kalibrasi conformal varian (b): s=${vLinFull.s} coverage=${vLinFull.coverage.toFixed(3)} sel=${vLinFull.nCells} tercile logTVL=[${vLinFull.terc.map((t) => t.toFixed(2)).join(", ")}] q15_global=${vLinFull.gQ15.toFixed(3)} q85_global=${vLinFull.gQ85.toFixed(3)}`);
console.log(`Target Aragon: Spearman>0,45 MdAPE<0,70 cov 0,68-0,72 -> pemenang: Spearman ${winner.spearman > 0.45 ? "LOLOS" : "GAGAL"}, MdAPE ${winner.mdape < 0.70 ? "LOLOS" : "GAGAL"}, cov ${winner.coverage >= 0.68 && winner.coverage <= 0.72 ? "LOLOS" : "GAGAL"}`);

// ---------------- 4) AUDIT KLASIFIKASI PRE-TOKEN (aturan baru) ----------------
// Lama: pre-token = mcap_usd == null; bertoken = mcap_usd != null.
// Baru: launched = punya symbol ATAU gecko_id (walau mcap null);
//       pre-token = TIDAK punya symbol DAN TIDAK punya mcap DAN TIDAK punya gecko_id.
console.log("\n== (4) audit klasifikasi pre-token (aturan baru) ==");
const hasSym = (p) => p.symbol !== null && p.symbol !== undefined && p.symbol !== "";
const hasGecko = (p) => p.gecko_id !== null && p.gecko_id !== undefined && p.gecko_id !== "";
const hasMcap = (p) => p.mcap_usd !== null && p.mcap_usd !== undefined;
const launchedNew = (p) => hasSym(p) || hasGecko(p);
const preNew = (p) => !hasSym(p) && !hasMcap(p) && !hasGecko(p);
const symNoMcap = all.filter((p) => hasSym(p) && !hasMcap(p));
const geckoNoMcap = all.filter((p) => hasGecko(p) && !hasMcap(p));
const symNoMcapNoGecko = all.filter((p) => hasSym(p) && !hasMcap(p) && !hasGecko(p));
const preOld = all.filter((p) => !hasMcap(p));
const preNewList = all.filter(preNew);
const launchedNewList = all.filter(launchedNew);
console.log(`total protokol: ${all.length}`);
console.log(`aturan LAMA: pre-token (mcap null) = ${preOld.length}; bertoken (mcap != null) = ${all.length - preOld.length}`);
console.log(`aturan BARU: pre-token = ${preNewList.length}; launched (symbol ATAU gecko_id) = ${launchedNewList.length}`);
console.log(`punya symbol tapi mcap null: ${symNoMcap.length} (klaim parent: 272)`);
console.log(`punya gecko_id tapi mcap null: ${geckoNoMcap.length}`);
console.log(`punya symbol, mcap null, gecko null: ${symNoMcapNoGecko.length}`);
console.log(`punya symbol DAN gecko_id tapi mcap null: ${symNoMcap.length - symNoMcapNoGecko.length}`);
console.log(`punya gecko_id tapi symbol null & mcap null: ${geckoNoMcap.filter((p) => !hasSym(p)).length}`);
console.log(`bertoken lama (mcap!=null) yang TIDAK punya symbol maupun gecko_id: ${all.filter((p) => hasMcap(p) && !hasSym(p) && !hasGecko(p)).length}`);
// watchlist di bawah aturan baru
const wlNew = WATCHLIST.map((s) => {
  const p = all.find((x) => x.slug === s);
  return { slug: s, preNew: preNew(p), sym: hasSym(p), gecko: hasGecko(p), mcap: hasMcap(p), tvl: p.tvl_usd };
});
const wlStillPre = wlNew.filter((w) => w.preNew);
console.log(`watchlist 40 slug: tetap pre-token (aturan baru) = ${wlStillPre.length}/40`);
for (const w of wlNew.filter((x) => !x.preNew)) {
  console.log(`  watchlist BUKAN pre-token baru: ${w.slug} symbol=${w.sym} gecko=${w.gecko} mcap=${w.mcap} tvl=${w.tvl}`);
}
// dampak ke komposisi board: segmen B = 200 pre-token TVL teratas (aturan lama)
const top200Old = [...preOld].sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug)).slice(0, 200);
const top200Set = new Set(top200Old.map((p) => p.slug));
const symNoMcapInTop200 = symNoMcap.filter((p) => top200Set.has(p.slug));
console.log(`dari ${symNoMcap.length} symbol-tanpa-mcap, masuk 200 pre-token TVL teratas (aturan lama, inkl. watchlist): ${symNoMcapInTop200.length}`);
// Koreksi penting untuk dampak board: segmen B spec §4.1 = pre-token DI LUAR
// watchlist, 200 teratas. 29 slug watchlist menempati 200 teratas lama, jadi
// hitungan board yang benar memakai daftar tanpa watchlist:
const wlSet = new Set(WATCHLIST);
const byTvlDesc = (a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug);
const oldB = preOld.filter((p) => !wlSet.has(p.slug)).sort(byTvlDesc).slice(0, 200);
const newB = preNewList.filter((p) => !wlSet.has(p.slug)).sort(byTvlDesc).slice(0, 200);
const oldBSet = new Set(oldB.map((p) => p.slug));
const removedB = oldB.filter((p) => !preNew(p));
const replacedB = newB.filter((p) => !oldBSet.has(p.slug));
console.log(`DAMPAK BOARD (segmen B, tanpa watchlist): ${removedB.length}/200 baris lama BUKAN pre-token baru`);
console.log(`  contoh terdepak: ${removedB.slice(0, 5).map((p) => `${p.slug}($${Math.round(p.tvl_usd / 1e6)}jt)`).join(", ")}`);
console.log(`  -> segmen B baru harus diisi ${replacedB.length} pre-token berikutnya; TVL teratas pengganti: ${replacedB.slice(0, 5).map((p) => `${p.slug}($${Math.round(p.tvl_usd / 1e6)}jt)`).join(", ")}`);
console.log(`  TVL batas bawah segmen B lama: $${Math.round(oldB[199].tvl_usd).toLocaleString("en-US")}; baru: $${Math.round(newB[199].tvl_usd).toLocaleString("en-US")}`);
console.log(`  (angka 103 di atas = hitungan literal 200 teratas inkl. watchlist; angka board yang benar = ${removedB.length})`);
// cek spesifik aave-v3
const aave = all.find((p) => p.slug === "aave-v3");
if (aave) {
  console.log(`aave-v3: symbol=${JSON.stringify(aave.symbol)} gecko_id=${JSON.stringify(aave.gecko_id)} mcap_usd=${aave.mcap_usd} tvl_usd=${aave.tvl_usd} -> aturan lama: ${hasMcap(aave) ? "bertoken" : "pre-token"}; aturan baru: ${preNew(aave) ? "pre-token" : "launched"}`);
} else {
  console.log("aave-v3: TIDAK ADA di snapshot");
}
