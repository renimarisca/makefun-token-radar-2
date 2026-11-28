// valuation-engine.ts — Linear logTVL-only OLS (model final ronde 2).
// Target y = log10(mcap_usd / tvl_usd) atas 128 protokol bertoken yang mcap-nya valid.
// Model: yhat = a + b * log10(TVL), OLS atas 128 baris training penuh.
// Menggantikan Hierarchical Shrinkage + k-NN residual ronde 1: eksperimen
// docs/bench-round2-experiment.md (verify/exp-round2.mjs) menunjukkan OLS
// logTVL-only menang di ketiga kriteria OOF (Spearman 0,310 vs 0,218;
// MdAPE 0,857 vs 0,904; R2 0,106 vs -0,017) — model "canggih" kalah di semua
// metrik, dan OLS fitur-lengkap (12 parameter) juga kalah (0,244 / 0,864 / 0,006).
// Tanpa acak liar: CV fold = index % 5 atas urutan slug; PRNG Mulberry32 seed
// 20261114 hanya disediakan sebagai cadangan dan tidak dipakai di jalur hitung.
import type { SnapProtocol } from "./snapshot-loader.ts";
import { ageDays } from "./snapshot-loader.ts";

export const SEED = 20261114;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const i = (sortedAsc.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (i - lo);
}

export function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
}

export function sd(xs: number[]): number {
  if (xs.length < 2) return 1;
  const m = mean(xs);
  const v = xs.reduce((a, b) => a + (b - m) * (b - m), 0) / (xs.length - 1);
  return Math.sqrt(v) || 1;
}

export function spearman(a: number[], b: number[]): number {
  const rank = (xs: number[]): number[] => {
    const order = xs.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    const r = new Array<number>(xs.length);
    let i = 0;
    while (i < order.length) {
      let j = i;
      while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) r[order[k][1]] = avg;
      i = j + 1;
    }
    return r;
  };
  const ra = rank(a);
  const rb = rank(b);
  const ma = mean(ra);
  const mb = mean(rb);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

/** MdAPE pada rasio FDV/TVL: median(|10^pred − 10^y| / 10^y). */
export function mdape(pred: number[], actual: number[]): number {
  const errs = pred.map((p, i) => Math.abs(Math.pow(10, p) - Math.pow(10, actual[i])) / Math.pow(10, actual[i]));
  return percentile([...errs].sort((a, b) => a - b), 0.5);
}

export interface TrainRow {
  p: SnapProtocol;
  y: number;
  logTvl: number;
  age: number | null;
  chg: number | null;
}

/** Training set: bertoken dengan mcap>0 dan tvl>0. 16 baris mcap 0/-1 dibuang (log tak terdefinisi). */
export function buildTrainingSet(protocols: SnapProtocol[]): { rows: TrainRow[]; excluded: string[] } {
  const rows: TrainRow[] = [];
  const excluded: string[] = [];
  for (const p of protocols) {
    if (p.mcap_usd !== null) {
      if (!(p.mcap_usd > 0) || !(p.tvl_usd > 0)) {
        excluded.push(p.slug);
        continue;
      }
      rows.push({ p, y: Math.log10(p.mcap_usd / p.tvl_usd), logTvl: Math.log10(p.tvl_usd), age: ageDays(p, "2026-11-14"), chg: p.change_7d });
    }
  }
  rows.sort((a, b) => a.p.slug.localeCompare(b.p.slug));
  excluded.sort();
  return { rows, excluded };
}

// ---------------------------------------------------------------- OLS logTVL-only
export interface LinearModel {
  intercept: number;
  slope: number;
  yMin: number;
  yMax: number;
  globalMean: number;
  n: number;
}

/** OLS y = a + b*logTVL atas baris training (rumus tertutup, deterministik). */
export function fitLinearLogTvl(rows: TrainRow[]): LinearModel {
  const xs = rows.map((r) => r.logTvl);
  const ys = rows.map((r) => r.y);
  const mx = mean(xs);
  const my = mean(ys);
  let num = 0, den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) * (xs[i] - mx);
  }
  const slope = den === 0 ? 0 : num / den;
  return {
    intercept: my - slope * mx,
    slope,
    yMin: Math.min(...ys),
    yMax: Math.max(...ys),
    globalMean: my,
    n: rows.length,
  };
}

/** Prediksi ŷ = a + b*logTVL, clip ke [min(y)−0,5 ; max(y)+0,5] (pengaman
 *  ekstrapolasi; pada data ini clip tidak pernah mengikat — ŷ board berada
 *  di [-2,26 ; -0,40] sementara rentang clip [-4,099 ; 3,102]). */
export function predictLinear(logTvl: number, model: LinearModel): number {
  const lo = model.yMin - 0.5;
  const hi = model.yMax + 0.5;
  return Math.min(hi, Math.max(lo, model.intercept + model.slope * logTvl));
}

/** Batas winsorize change_7d (persentil 5–95 training, null -> 0) — hanya
 *  dipakai komponen momentum LPS di launch-scorer; model linear tidak
 *  memakai change_7d sama sekali. */
export function chgWinsorBounds(rows: TrainRow[]): { chgLo: number; chgHi: number } {
  const chgs = rows.map((r) => r.chg ?? 0).sort((a, b) => a - b);
  return { chgLo: percentile(chgs, 0.05), chgHi: percentile(chgs, 0.95) };
}
