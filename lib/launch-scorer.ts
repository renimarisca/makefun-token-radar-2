// launch-scorer.ts — Launch Readiness Score (LPS 0–100) + Expected Airdrop Pool + Net Farm EV.
// LPS BUKAN probabilitas terkalibrasi; label UI: "Launch Readiness Score /100".
import type { SnapProtocol } from "./snapshot-loader.ts";
import { ageDays, hasRecordedToken } from "./snapshot-loader.ts";

const TOKEN_LAUNCH_CATS = new Set([
  "Dexs", "Lending", "Yield", "Liquid Staking", "Derivatives", "RWA", "Restaking", "Perps",
]);
const NO_TOKEN_CATS = new Set(["Bridge", "Canonical Bridge", "CEX", "Cross Chain Bridge"]);

export function scoreLaunchReadiness(p: SnapProtocol, asOf: string, chgW: number): number {
  let score = 0;
  // Komponen "tanpa token tercatat" (40 poin): pre-token aturan baru — tidak
  // punya symbol DAN tidak punya mcap DAN tidak punya gecko_id. Protokol
  // bersymbol (mis. aave-v3) mendapat 0 di komponen ini walau mcap-nya null.
  const noToken = !hasRecordedToken(p);
  if (noToken) score += 40;
  const age = ageDays(p, asOf);
  if (age === null) score += 10;
  else score += 20 * Math.min(1, age / 1095);
  const mom = Math.min(1, Math.max(0, (chgW + 20) / 40));
  score += 15 * mom;
  const scale = Math.min(1, Math.max(0, (Math.log10(p.tvl_usd) - 7) / 2));
  score += 15 * scale;
  const cat = p.category ?? "";
  if (NO_TOKEN_CATS.has(cat)) score += 0;
  else if (TOKEN_LAUNCH_CATS.has(cat)) score += 10;
  else score += 5;
  return Math.round(Math.min(100, Math.max(0, score)) * 10) / 10;
}

export function airdropPoolUsd(impliedFdvP50: number, lps: number): { pool: number; rate: number } {
  const rate = 0.05 + 0.05 * (lps / 100);
  return { pool: rate * impliedFdvP50, rate };
}

/** expected_share = clamp(tier / (TVL*0,02), 0,0001, 0,05): farming pro-rata atas ~2% TVL aktif. */
export function expectedShare(tier: number, tvl: number): number {
  return Math.min(0.05, Math.max(0.0001, tier / (tvl * 0.02)));
}

export function netFarmEvUsd(poolUsd: number, tier: number, tvl: number, totalCost: number): { net: number; gross: number; share: number } {
  const share = expectedShare(tier, tvl);
  const gross = poolUsd * share;
  return { net: gross - totalCost, gross, share };
}
