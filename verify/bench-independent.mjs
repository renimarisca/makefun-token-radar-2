// bench-independent.mjs — Bench INDEPENDEN (ditulis dari nol dari docs/spec.md,
// tanpa mengimpor lib/ repo). Memverifikasi klaim builder + 3 varian eksperimen.
// Node 22+ stdlib-only. Tanpa Math.random / Date.now.
// Pemakaian: node bench-independent.mjs <path-snapshot.json>
import { readFileSync } from "node:fs";

const SNAP = process.argv[2];
if (!SNAP) { console.error("usage: node bench-independent.mjs <snapshot.json>"); process.exit(2); }
const AS_OF = "2026-11-14";
const snap = JSON.parse(readFileSync(SNAP, "utf8"));
const protos = [...snap.protocols].sort((a, b) => a.slug.localeCompare(b.slug));

// ---------- util ----------
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const sd = (xs) => {
  if (xs.length < 2) return 1;
  const m = mean(xs);
  const v = xs.reduce((a, b) => a + (b - m) * (b - m), 0) / (xs.length - 1);
  return Math.sqrt(v) || 1;
};
function pct(sortedAsc, p) {
  if (!sortedAsc.length) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const i = (sortedAsc.length - 1) * p;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (i - lo);
}
function ranksAvg(xs) {
  const order = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const r = new Array(xs.length);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[order[k][1]] = avg;
    i = j + 1;
  }
  return r;
}
function spearman(a, b) {
  const ra = ranksAvg(a), rb = ranksAvg(b);
  const ma = mean(ra), mb = mean(rb);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}
function pearson(a, b) {
  const ma = mean(a), mb = mean(b);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}
function mdape(pred, actual) {
  const errs = pred.map((p, i) => Math.abs(Math.pow(10, p) - Math.pow(10, actual[i])) / Math.pow(10, actual[i]));
  return pct([...errs].sort((a, b) => a - b), 0.5);
}
function r2(pred, actual) {
  const m = mean(actual);
  const ssTot = actual.reduce((a, y) => a + (y - m) ** 2, 0);
  const ssRes = actual.reduce((a, y, i) => a + (y - pred[i]) ** 2, 0);
  return 1 - ssRes / ssTot;
}
function ageDays(p) {
  if (!p.listed_at) return null;
  return Math.max(0, Math.floor((Date.parse(AS_OF + "T00:00:00Z") - Date.parse(p.listed_at + "T00:00:00Z")) / 86400000));
}

// ---------- training set ----------
const train = [];
const excluded = [];
for (const p of protos) {
  if (p.mcap_usd !== null) {
    if (!(p.mcap_usd > 0) || !(p.tvl_usd > 0)) { excluded.push(p.slug); continue; }
    train.push({ p, y: Math.log10(p.mcap_usd / p.tvl_usd), logTvl: Math.log10(p.tvl_usd) });
  }
}
train.sort((a, b) => a.p.slug.localeCompare(b.p.slug));
excluded.sort();
console.log(`train n=${train.length} excluded=${excluded.length} (${excluded.join(",")})`);
console.log(`y: median=${pct([...train.map((r) => r.y)].sort((a, b) => a - b), 0.5).toFixed(3)} mean=${mean(train.map((r) => r.y)).toFixed(3)} min=${Math.min(...train.map((r) => r.y)).toFixed(3)} max=${Math.max(...train.map((r) => r.y)).toFixed(3)}`);

// ---------- diagnostik klaim builder ----------
const logTvls = train.map((r) => r.logTvl);
console.log(`diagnostik: corr(logTVL, y) = ${pearson(logTvls, train.map((r) => r.y)).toFixed(3)} (klaim builder -0,41)`);
// LOO group-mean (kategori): prediksi = mean y kategori lain (tanpa diri sendiri)
const catGroups = new Map();
for (const r of train) {
  const k = r.p.category ?? "null";
  if (!catGroups.has(k)) catGroups.set(k, []);
  catGroups.get(k).push(r.y);
}
const looCat = train.map((r) => {
  const g = catGroups.get(r.p.category ?? "null");
  const n = g.length;
  return n < 2 ? mean(train.map((x) => x.y)) : (g.reduce((a, b) => a + b, 0) - r.y) / (n - 1);
});
console.log(`diagnostik: LOO category-mean Spearman = ${spearman(looCat, train.map((r) => r.y)).toFixed(3)} (klaim builder ~0,03)`);
const inCat = train.map((r) => mean(catGroups.get(r.p.category ?? "null")));
console.log(`diagnostik: in-sample category-mean Spearman = ${spearman(inCat, train.map((r) => r.y)).toFixed(3)} (klaim builder +0,37)`);
// Tambahan (verifikasi adil atas klaim builder): LOO + in-sample untuk BASELINE
// KOMBINASI 0,6 kategori + 0,4 ekosistem, dengan aturan n<3 -> prior global —
// bukan mean kategori murni. Ini yang dipakai model sebagai ŷ_base.
const ecoGroups = new Map();
for (const r of train) {
  const k = r.p.chains[0] ?? "null";
  if (!ecoGroups.has(k)) ecoGroups.set(k, []);
  ecoGroups.get(k).push(r.y);
}
const gm = mean(train.map((r) => r.y));
function looMean(groups, key, selfY) {
  const g = groups.get(key);
  if (!g || g.length < 3) return gm; // aturan n<3 -> prior global (spec §3.2)
  return (g.reduce((a, b) => a + b, 0) - selfY) / (g.length - 1);
}
function inMean(groups, key) {
  const g = groups.get(key);
  if (!g || g.length < 3) return gm;
  return mean(g);
}
const looBase = train.map((r) => 0.6 * looMean(catGroups, r.p.category ?? "null", r.y) + 0.4 * looMean(ecoGroups, r.p.chains[0] ?? "null", r.y));
console.log(`diagnostik: LOO baseline kombinasi (0,6 cat + 0,4 eco, n<3->global) Spearman = ${spearman(looBase, train.map((r) => r.y)).toFixed(3)} (klaim builder ~0,03)`);
const inBase = train.map((r) => 0.6 * inMean(catGroups, r.p.category ?? "null") + 0.4 * inMean(ecoGroups, r.p.chains[0] ?? "null"));
console.log(`diagnostik: in-sample baseline kombinasi Spearman = ${spearman(inBase, train.map((r) => r.y)).toFixed(3)} (klaim builder +0,37)`);
// LOO mean kategori murni DENGAN aturan n<3 -> global (varian definisi kedua)
const looCat2 = train.map((r) => looMean(catGroups, r.p.category ?? "null", r.y));
console.log(`diagnostik: LOO category-mean (n<3->global) Spearman = ${spearman(looCat2, train.map((r) => r.y)).toFixed(3)}`);

// ---------- fitur (spec §3.4) ----------
const SHARE = ["Ethereum", "Solana", "Base", "Arbitrum", "Sui"];
const W = [1.5, 1.5, 1.0, 0.75, 0.5, 0.5, 0.5, 0.5, 0.5, 1.0, 1.0]; // bobot fitur kontinu
function fitStats(rows) {
  const chgs = rows.map((r) => r.p.change_7d ?? 0).sort((a, b) => a - b);
  const ages = rows.map((r) => ageDays(r.p)).filter((a) => a !== null).sort((a, b) => a - b);
  const cats = [...new Set(rows.map((r) => r.p.category ?? "null"))].sort().filter((c) => c !== "null");
  const st = { chgLo: pct(chgs, 0.05), chgHi: pct(chgs, 0.95), medianAge: pct(ages, 0.5), cats };
  // rank mean/sd per fitur kontinu (0..10) atas training fold
  const raws = rows.map((r) => rawFeat(r.p, st));
  st.rankMean = []; st.rankSd = [];
  for (let j = 0; j < 11; j++) {
    const col = raws.map((f) => f[j]).sort((a, b) => a - b);
    const rk = raws.map((f) => {
      let le = 0;
      for (const v of col) if (v <= f[j]) le++;
      return le / col.length;
    });
    st.rankMean.push(mean(rk));
    st.rankSd.push(sd(rk));
  }
  st.trainRaw = raws;
  return st;
}
function rawFeat(p, st) {
  const lt = Math.log10(p.tvl_usd);
  const nCh = Math.min(12, Math.max(1, p.chains.length));
  const chg = p.change_7d === null ? 0 : Math.min(st.chgHi, Math.max(st.chgLo, p.change_7d));
  const age = ageDays(p);
  const f = [lt, lt * lt, 1 / nCh, nCh,
    ...SHARE.map((c) => (p.chains.includes(c) ? 1 : 0)),
    chg, Math.log10(1 + (age === null ? st.medianAge : age))];
  for (const c of st.cats) f.push(p.category === c ? 1 : 0);
  f.push(p.category === null || !st.cats.includes(p.category) ? 1 : 0);
  return f;
}
function zVec(p, st) {
  const raw = rawFeat(p, st);
  const z = [];
  for (let j = 0; j < 11; j++) {
    const col = st.trainRaw.map((f) => f[j]).sort((a, b) => a - b);
    let le = 0;
    for (const v of col) if (v <= raw[j]) le++;
    const r = le / col.length;
    z.push((r - st.rankMean[j]) / st.rankSd[j]);
  }
  for (let j = 11; j < raw.length; j++) z.push(raw[j]);
  return z;
}
function dist(a, b) {
  let s = 0;
  for (let j = 0; j < 11; j++) s += W[j] * (a[j] - b[j]) ** 2;
  for (let j = 11; j < a.length; j++) s += 0.5 * (a[j] - b[j]) ** 2;
  return Math.sqrt(s);
}

// ---------- shrinkage ----------
function grp(rows, keyFn) {
  const acc = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!acc.has(k)) acc.set(k, []);
    acc.get(k).push(r.y);
  }
  const out = new Map();
  for (const [k, v] of acc) out.set(k, { n: v.length, mean: mean(v) });
  return out;
}
function fitShrink(rows, k) {
  return {
    g: mean(rows.map((r) => r.y)), k,
    cat: grp(rows, (r) => r.p.category ?? "null"),
    eco: grp(rows, (r) => r.p.chains[0] ?? "null"),
    yMin: Math.min(...rows.map((r) => r.y)),
    yMax: Math.max(...rows.map((r) => r.y)),
  };
}
function shrunk(g, gm, k) {
  if (!g || g.n < 3) return gm;
  return (g.n / (g.n + k)) * g.mean + (k / (g.n + k)) * gm;
}
function basePred(p, m) {
  return 0.6 * shrunk(m.cat.get(p.category ?? "null"), m.g, m.k)
    + 0.4 * shrunk(m.eco.get(p.chains[0] ?? "null"), m.g, m.k);
}

// ---------- k-NN residual ----------
function fitKnnH(trainZ, k) {
  const kth = [];
  for (let i = 0; i < trainZ.length; i++) {
    const ds = [];
    for (let j = 0; j < trainZ.length; j++) if (i !== j) ds.push(dist(trainZ[i], trainZ[j]));
    ds.sort((a, b) => a - b);
    kth.push(ds[Math.min(k - 1, ds.length - 1)] ?? 1);
  }
  kth.sort((a, b) => a - b);
  const h = pct(kth, 0.5);
  return h > 0 ? h : 1e-6;
}
function knnPred(z, trainZ, resids, slugs, k, h, excludeSlug) {
  const scored = [];
  for (let j = 0; j < trainZ.length; j++) {
    if (excludeSlug && slugs[j] === excludeSlug) continue;
    scored.push([dist(z, trainZ[j]), resids[j]]);
  }
  scored.sort((a, b) => a[0] - b[0]);
  let num = 0, den = 0;
  for (const [d, r] of scored.slice(0, k)) {
    const w = Math.exp(-((d / h) ** 2));
    num += w * r; den += w;
  }
  return den === 0 ? 0 : num / den;
}

// ---------- conformal (spec §3.6) ----------
function cellKey(lt, catN, terc) {
  const t = lt <= terc[0] ? 0 : lt <= terc[1] ? 1 : 2;
  const b = catN < 5 ? 0 : catN <= 14 ? 1 : 2;
  return `${t}:${b}`;
}
function calibrate(oof) {
  const lts = oof.map((o) => o.logTvl).sort((a, b) => a - b);
  const terc = [pct(lts, 1 / 3), pct(lts, 2 / 3)];
  const res = oof.map((o) => o.y - o.yhat);
  const gq = { q15: pct([...res].sort((a, b) => a - b), 0.15), q85: pct([...res].sort((a, b) => a - b), 0.85) };
  const byCell = new Map();
  for (const o of oof) {
    const k = cellKey(o.logTvl, o.catN, terc);
    if (!byCell.has(k)) byCell.set(k, []);
    byCell.get(k).push(o.y - o.yhat);
  }
  const cells = new Map();
  for (const [k, rs] of byCell) {
    if (rs.length < 10) continue;
    const s = [...rs].sort((a, b) => a - b);
    cells.set(k, { q15: pct(s, 0.15), q85: pct(s, 0.85), n: rs.length });
  }
  let bestS = 1.0, bestCov = -1, bestDiff = Infinity;
  for (const s of [0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.2]) {
    let hit = 0;
    for (const o of oof) {
      const c = cells.get(cellKey(o.logTvl, o.catN, terc));
      const q15 = (c ? c.q15 : gq.q15) * s;
      const q85 = (c ? c.q85 : gq.q85) * s;
      if (o.y >= o.yhat + q15 && o.y <= o.yhat + q85) hit++;
    }
    const cov = hit / oof.length;
    const d = Math.abs(cov - 0.7);
    if (d < bestDiff - 1e-12 || (Math.abs(d - bestDiff) < 1e-12 && s < bestS)) { bestDiff = d; bestS = s; bestCov = cov; }
  }
  return { scale: bestS, coverage: bestCov, nCells: cells.size, terc };
}

// ---------- OOF pipeline umum ----------
// mode: "full" (shrinkage+kNN), "base" (shrinkage saja), "linear" (OLS logTVL-only),
// knnK dipakai hanya untuk mode full.
function oofRun(kShrink, knnK, mode) {
  const n = train.length;
  const yhat = new Array(n).fill(0);
  const ys = train.map((r) => r.y);
  for (let f = 0; f < 5; f++) {
    const testIdx = [], trainIdx = [];
    train.forEach((_, i) => ((i % 5) === f ? testIdx : trainIdx).push(i));
    const tr = trainIdx.map((i) => train[i]);
    if (mode === "linear") {
      // OLS y ~ a + b*logTvl atas fold-train
      const xs = tr.map((r) => r.logTvl), yy = tr.map((r) => r.y);
      const mx = mean(xs), my = mean(yy);
      let num = 0, den = 0;
      for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (yy[i] - my); den += (xs[i] - mx) ** 2; }
      const b = den === 0 ? 0 : num / den;
      const a = my - b * mx;
      for (const i of testIdx) yhat[i] = a + b * train[i].logTvl;
      continue;
    }
    const m = fitShrink(tr, kShrink);
    const st = fitStats(tr);
    const trainZ = tr.map((r) => zVec(r.p, st));
    const resids = tr.map((r) => r.y - basePred(r.p, m));
    const h = mode === "full" ? fitKnnH(trainZ, knnK) : 1;
    for (const i of testIdx) {
      const r = train[i];
      const b0 = basePred(r.p, m);
      let pred = b0;
      if (mode === "full") {
        const z = zVec(r.p, st);
        pred = b0 + knnPred(z, trainZ, resids, tr.map((x) => x.p.slug), knnK, h);
      }
      yhat[i] = Math.min(m.yMax + 0.5, Math.max(m.yMin - 0.5, pred));
    }
  }
  const catN = new Map();
  for (const r of train) catN.set(r.p.category ?? "null", (catN.get(r.p.category ?? "null") ?? 0) + 1);
  const oof = train.map((r, i) => ({ y: r.y, yhat: yhat[i], logTvl: r.logTvl, catN: catN.get(r.p.category ?? "null") ?? 0 }));
  const conf = calibrate(oof);
  return { yhat, spearman: spearman(yhat, ys), mdape: mdape(yhat, ys), r2: r2(yhat, ys), coverage: conf.coverage, s: conf.scale, nCells: conf.nCells };
}

// ---------- 1) reproduksi klaim builder ----------
// pilih k shrinkage via MdAPE base-only
let bestK = 5, bestMd = Infinity;
const shrinkGrid = {};
for (const k of [1, 2, 3, 5, 8, 12, 20, 30]) {
  const r = oofRun(k, 9, "base");
  shrinkGrid[k] = r.mdape;
  if (r.mdape < bestMd - 1e-12) { bestMd = r.mdape; bestK = k; }
}
console.log(`grid shrinkage MdAPE base-only: ${JSON.stringify(shrinkGrid)} -> k=${bestK}`);
// pilih k k-NN via MdAPE final
let bestKnn = 9, bestMd2 = Infinity;
const knnGrid = {};
for (const k of [5, 7, 9, 11, 15]) {
  const r = oofRun(bestK, k, "full");
  knnGrid[k] = r.mdape;
  if (r.mdape < bestMd2 - 1e-12) { bestMd2 = r.mdape; bestKnn = k; }
}
console.log(`grid k-NN MdAPE final: ${JSON.stringify(knnGrid)} -> k=${bestKnn}`);
// bandwidth h final atas training penuh
{
  const m = fitShrink(train, bestK);
  const st = fitStats(train);
  const trainZ = train.map((r) => zVec(r.p, st));
  const h = fitKnnH(trainZ, bestKnn);
  console.log(`bandwidth h final (training penuh, k=${bestKnn}): ${h.toFixed(3)} (klaim builder 2,754)`);
}
const final = oofRun(bestK, bestKnn, "full");
console.log(`FINAL (reproduksi): spearman=${final.spearman.toFixed(3)} mdape=${final.mdape.toFixed(3)} coverage=${final.coverage.toFixed(3)} R2=${final.r2.toFixed(3)} k=${bestK} knnK=${bestKnn} s=${final.s} sel=${final.nCells}`);
console.log(`KLAIM BUILDER    : spearman=0,218 mdape=0,904 coverage=0,695 R2=-0,017 k=20 knnK=15 s=1,05`);

// ---------- 2) eksperimen varian ----------
const vLinear = oofRun(bestK, bestKnn, "linear");
console.log(`VARIAN (a) linear logTVL-only : spearman=${vLinear.spearman.toFixed(3)} mdape=${vLinear.mdape.toFixed(3)} coverage=${vLinear.coverage.toFixed(3)} R2=${vLinear.r2.toFixed(3)} s=${vLinear.s}`);
const vBase = oofRun(bestK, bestKnn, "base");
console.log(`VARIAN (b) shrinkage saja     : spearman=${vBase.spearman.toFixed(3)} mdape=${vBase.mdape.toFixed(3)} coverage=${vBase.coverage.toFixed(3)} R2=${vBase.r2.toFixed(3)} s=${vBase.s}`);
const vK5 = oofRun(bestK, 5, "full");
console.log(`VARIAN (c) k-NN k=5           : spearman=${vK5.spearman.toFixed(3)} mdape=${vK5.mdape.toFixed(3)} coverage=${vK5.coverage.toFixed(3)} R2=${vK5.r2.toFixed(3)} s=${vK5.s}`);
// tambahan: linear + k-NN residual? tidak — koridor spec hanya 3 varian di atas.
