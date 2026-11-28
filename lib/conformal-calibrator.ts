// conformal-calibrator.ts — split-conformal per sel ketidakpastian (§3.6).
// Sel = tercile log_tvl × ukuran sampel kategori (n<5, 5–14, >=15). Sel n<10
// jatuh ke sel global. Faktor skala s dipilih atas OOF lalu dibekukan.
import { percentile } from "./valuation-engine.ts";
import type { SnapProtocol } from "./snapshot-loader.ts";

export interface ConformalModel {
  q15Global: number;
  q85Global: number;
  cells: Map<string, { q15: number; q85: number; n: number }>;
  tvlTerciles: [number, number];
  scale: number;
  coverageOof: number;
}

export function cellKey(logTvl: number, catN: number, terciles: [number, number]): string {
  const t = logTvl <= terciles[0] ? 0 : logTvl <= terciles[1] ? 1 : 2;
  const b = catN < 5 ? 0 : catN <= 14 ? 1 : 2;
  return `${t}:${b}`;
}

function quantiles(resids: number[]): { q15: number; q85: number } {
  const s = [...resids].sort((a, b) => a - b);
  return { q15: percentile(s, 0.15), q85: percentile(s, 0.85) };
}

export function calibrateConformalBand(
  oof: { p: SnapProtocol; y: number; yhat: number; logTvl: number; catN: number }[],
): ConformalModel {
  const logTvls = oof.map((o) => o.logTvl).sort((a, b) => a - b);
  const terciles: [number, number] = [percentile(logTvls, 1 / 3), percentile(logTvls, 2 / 3)];
  const resids = oof.map((o) => o.y - o.yhat);
  const gq = quantiles(resids);
  const byCell = new Map<string, number[]>();
  for (const o of oof) {
    const key = cellKey(o.logTvl, o.catN, terciles);
    if (!byCell.has(key)) byCell.set(key, []);
    byCell.get(key)!.push(o.y - o.yhat);
  }
  const cells = new Map<string, { q15: number; q85: number; n: number }>();
  for (const [key, rs] of [...byCell.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (rs.length < 10) continue; // fallback ke global
    const q = quantiles(rs);
    cells.set(key, { ...q, n: rs.length });
  }
  // Pilih skala s: cakupan OOF sedekat mungkin ke 0,70.
  const scales = [0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.2];
  let bestS = 1.0;
  let bestCov = -1;
  let bestDiff = Infinity;
  for (const s of scales) {
    let hit = 0;
    for (const o of oof) {
      const cell = cells.get(cellKey(o.logTvl, o.catN, terciles));
      const q15 = (cell ? cell.q15 : gq.q15) * s;
      const q85 = (cell ? cell.q85 : gq.q85) * s;
      if (o.y >= o.yhat + q15 && o.y <= o.yhat + q85) hit++;
    }
    const cov = hit / oof.length;
    const diff = Math.abs(cov - 0.7);
    if (diff < bestDiff - 1e-12 || (Math.abs(diff - bestDiff) < 1e-12 && s < bestS)) {
      bestDiff = diff;
      bestS = s;
      bestCov = cov;
    }
  }
  return { q15Global: gq.q15, q85Global: gq.q85, cells, tvlTerciles: terciles, scale: bestS, coverageOof: bestCov };
}

export function conformalInterval(
  yhat: number, logTvl: number, catN: number, model: ConformalModel,
): { q15: number; q85: number } {
  const cell = model.cells.get(cellKey(logTvl, catN, model.tvlTerciles));
  const q15 = (cell ? cell.q15 : model.q15Global) * model.scale;
  const q85 = (cell ? cell.q85 : model.q85Global) * model.scale;
  return { q15: yhat + q15, q85: yhat + q85 };
}
