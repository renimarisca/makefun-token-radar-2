// board-assembler.ts — komposisi 300 baris + ranking 2 lapis + cap/dedup §4.3.
// Klasifikasi ronde 2: launched = punya symbol ATAU gecko_id (walau mcap null);
// pre-token = TIDAK punya symbol DAN TIDAK punya mcap DAN TIDAK punya gecko_id
// (hasRecordedToken dari snapshot-loader.ts). Aturan lama (mcap==null) salah
// mengklasifikasi 272 protokol bersymbol-tanpa-mcap sebagai pre-token.
import type { SnapProtocol } from "./snapshot-loader.ts";
import { hasRecordedToken } from "./snapshot-loader.ts";

export interface BoardRowInput {
  p: SnapProtocol;
  impliedP50: number;
  impliedP15: number;
  impliedP85: number;
  multiple: number;
  launchScore: number;
  poolUsd: number;
  netEv: number;
  totalCost: number;
  farmSteps: string[];
  ageDays: number | null;
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  token_status: "pre-token" | "token-listed";
  is_watchlist: boolean;
  implied_p15_usd: number;
  implied_p85_usd: number;
  launch_score: number;
  airdrop_pool_usd: number;
  net_farm_ev_usd: number;
  capital_efficiency: number;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  multiple_p50: number;
  mcap_usd?: number | null;
}

/** Pilih 300 slug: 40 watchlist + 200 pre-token TVL teratas + 60 launched TVL teratas.
 *  Pre-token / launched mengikuti aturan baru (spec §4.1 ronde 2):
 *  launched = hasRecordedToken (symbol ATAU gecko_id ATAU mcap); pre-token = sebaliknya.
 *  Dampak terverifikasi: 121/200 baris segmen B ronde 1 diganti; batas bawah TVL
 *  segmen B $62,87 jt → $14,90 jt. */
export function selectBoardSlugs(protocols: SnapProtocol[], watchlist: string[]): string[] {
  const watch = new Set(watchlist);
  const pre = protocols
    .filter((p) => !hasRecordedToken(p) && !watch.has(p.slug))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug))
    .slice(0, 200);
  const listed = protocols
    .filter((p) => hasRecordedToken(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug))
    .slice(0, 60);
  const out = [...watchlist];
  for (const p of pre) out.push(p.slug);
  for (const p of listed) out.push(p.slug);
  return out;
}

/** Paksa monotonik tak-naik + dedup $1 di dalam satu lapis (sudah terurut nilai DESC). */
export function enforceMonotoneValues(values: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < values.length; i++) {
    let v = Math.max(1, Math.round(values[i]));
    if (i > 0 && v > out[i - 1]) v = out[i - 1];
    if (i > 0 && v === out[i - 1]) v = out[i - 1] - 1;
    if (v < 1) v = 1;
    out.push(v);
  }
  return out;
}

/** Rakit 300 baris: ranking 2 lapis, cap antar-lapis di nilai rank 240. */
export function assembleBoardRows(inputs: BoardRowInput[], watchlist: string[]): BoardRow[] {
  const watch = new Set(watchlist);
  const pre = inputs
    .filter((r) => !hasRecordedToken(r.p))
    .sort((a, b) => b.impliedP50 - a.impliedP50 || a.p.slug.localeCompare(b.p.slug));
  const listed = inputs
    .filter((r) => hasRecordedToken(r.p))
    .sort((a, b) => b.impliedP50 - a.impliedP50 || a.p.slug.localeCompare(b.p.slug));
  if (pre.length !== 240) throw new Error(`board: pre-token harus 240, dapat ${pre.length}`);
  if (listed.length !== 60) throw new Error(`board: launched harus 60, dapat ${listed.length}`);
  // Monotonik + dedup $1 diterapkan atas SELURUH 300 baris (bukan per lapis saja),
  // supaya rank 241 tidak bernilai sama persis dengan rank 240 (cap antar-lapis).
  const allRaw = [...pre.map((r) => r.impliedP50), ...listed.map((r) => Math.min(r.impliedP50, Math.round(pre[239].impliedP50)))];
  const allValues = enforceMonotoneValues(allRaw);
  const preValues = allValues.slice(0, 240);
  const listedValues = allValues.slice(240);
  const rows: BoardRow[] = [];
  const push = (r: BoardRowInput, rank: number, value: number) => {
    const tokenListed = hasRecordedToken(r.p);
    rows.push({
      slug: r.p.slug,
      name: r.p.name && r.p.name.trim() ? r.p.name : r.p.slug,
      rank,
      implied_value_usd: value,
      farm_steps: r.farmSteps,
      token_status: tokenListed ? "token-listed" : "pre-token",
      is_watchlist: watch.has(r.p.slug),
      implied_p15_usd: Math.max(1, Math.round(r.impliedP15)),
      implied_p85_usd: Math.max(1, Math.round(r.impliedP85)),
      launch_score: r.launchScore,
      airdrop_pool_usd: Math.round(r.poolUsd),
      net_farm_ev_usd: Math.round(r.netEv * 100) / 100,
      capital_efficiency: Math.round((r.netEv / Math.max(0.01, r.totalCost)) * 100) / 100,
      category: r.p.category,
      chains: r.p.chains,
      tvl_usd: r.p.tvl_usd,
      change_7d: r.p.change_7d,
      age_days: r.ageDays,
      multiple_p50: Math.round(r.multiple * 1000) / 1000,
      ...(tokenListed ? { mcap_usd: r.p.mcap_usd } : {}),
    });
  };
  pre.forEach((r, i) => push(r, i + 1, preValues[i]));
  listed.forEach((r, i) => push(r, 241 + i, listedValues[i]));
  assertBoard(rows, watchlist);
  return rows;
}

export function assertBoard(rows: BoardRow[], watchlist: string[]): void {
  if (rows.length !== 300) throw new Error(`board: harus 300 baris, dapat ${rows.length}`);
  const ranks = rows.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < 300; i++) if (ranks[i] !== i + 1) throw new Error(`board: rank ${i + 1} hilang/duplikat`);
  const byRank = [...rows].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) {
    if (byRank[i].implied_value_usd > byRank[i - 1].implied_value_usd) {
      throw new Error(`board: implied naik di rank ${byRank[i].rank}`);
    }
  }
  const vals = new Set(byRank.map((r) => r.implied_value_usd));
  if (vals.size < 2) throw new Error("board: semua implied sama");
  const slugs = new Set(byRank.map((r) => r.slug));
  if (slugs.size !== 300) throw new Error("board: slug duplikat");
  for (const w of watchlist) if (!slugs.has(w)) throw new Error(`board: watchlist hilang: ${w}`);
  for (const r of byRank) {
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd < 1) {
      throw new Error(`board: implied tidak valid: ${r.slug}`);
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      throw new Error(`board: farm_steps ${r.slug}: ${r.farm_steps.length}`);
    }
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) throw new Error(`board: farm_steps ${r.slug}: panjang ${t.length}`);
    }
  }
}
