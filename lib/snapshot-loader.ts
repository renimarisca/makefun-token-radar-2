// snapshot-loader.ts — baca + validasi snapshot DefiLlama beku (as_of 2026-11-14).
// Standar: tiap protokol membawa tepat 10 field; watchlist 40 slug dibaca apa adanya.
import { readFileSync } from "node:fs";

export interface SnapProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  floor_usd: number;
  protocols: SnapProtocol[];
  watchlist: string[];
}

const EXPECTED_FIELDS = [
  "slug", "name", "category", "chains", "tvl_usd",
  "change_7d", "mcap_usd", "listed_at", "gecko_id", "symbol",
];

export function loadSnapshot(path: string): Snapshot {
  const raw = readFileSync(path, "utf8");
  const data = JSON.parse(raw) as Snapshot;
  if (typeof data.as_of !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.as_of)) {
    throw new Error("snapshot: as_of bukan tanggal YYYY-MM-DD");
  }
  if (!Array.isArray(data.protocols) || data.protocols.length < 100) {
    throw new Error("snapshot: protocols terlalu sedikit");
  }
  if (!Array.isArray(data.watchlist) || data.watchlist.length !== 40) {
    throw new Error(`snapshot: watchlist harus 40, dapat ${data.watchlist.length}`);
  }
  const slugs = new Set<string>();
  for (const p of data.protocols) {
    const keys = Object.keys(p).sort();
    const want = [...EXPECTED_FIELDS].sort();
    if (keys.join(",") !== want.join(",")) {
      throw new Error(`snapshot: protokol ${p.slug} field tidak tepat 10`);
    }
    if (typeof p.slug !== "string" || /\s/.test(p.slug) || slugs.has(p.slug)) {
      throw new Error(`snapshot: slug tidak valid/duplikat: ${p.slug}`);
    }
    slugs.add(p.slug);
    if (typeof p.tvl_usd !== "number" || !(p.tvl_usd > 0)) {
      throw new Error(`snapshot: tvl_usd tidak valid: ${p.slug}`);
    }
    if (!Array.isArray(p.chains) || p.chains.length === 0) {
      throw new Error(`snapshot: chains kosong: ${p.slug}`);
    }
  }
  for (const w of data.watchlist) {
    if (!slugs.has(w)) throw new Error(`snapshot: watchlist slug tidak ada: ${w}`);
  }
  // Protokol terurut slug di snapshot; kunci urutan itu untuk determinisme.
  const sorted = [...data.protocols].sort((a, b) => a.slug.localeCompare(b.slug));
  return { as_of: data.as_of, floor_usd: data.floor_usd, protocols: sorted, watchlist: [...data.watchlist].sort() };
}

/** Umur dalam hari dari listed_at ke tanggal acuan as_of; null bila tak tercatat. */
export function ageDays(p: SnapProtocol, asOf: string): number | null {
  if (!p.listed_at) return null;
  const ms = Date.parse(asOf + "T00:00:00Z") - Date.parse(p.listed_at + "T00:00:00Z");
  return Math.max(0, Math.floor(ms / 86400000));
}

/** True bila snapshot mencatat token (gecko/symbol/mcap ada). Bukan klaim "punya token". */
export function hasRecordedToken(p: SnapProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}
