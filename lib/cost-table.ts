// cost-table.ts — tabel biaya deterministik per rantai (USD) + borrow/lockup.
// Angka bridge non-Ethereum adalah estimasi asumsi implementasi (lihat docs/bench.md),
// bukan harga pasar terverifikasi. Semua biaya dalam dolar, dibulatkan 2 desimal di akhir.

export interface ChainCost {
  approve: number;
  opMid: number; // deposit/swap/loop sekali, titik tengah range
  opLo: number;
  opHi: number;
  bridge: number;
  txBase: number;
  rent: number; // per akun/objek (Solana/Sui/Aptos), 0 bila tidak ada
  slippageBps: number;
}

export const CHAIN_COSTS: Record<string, ChainCost> = {
  Ethereum: { approve: 1.8, opMid: 10.25, opLo: 6.5, opHi: 14.0, bridge: 8.0, txBase: 0, rent: 0, slippageBps: 5 },
  Arbitrum: { approve: 0.02, opMid: 0.17, opLo: 0.08, opHi: 0.25, bridge: 0.5, txBase: 0, rent: 0, slippageBps: 3 },
  Optimism: { approve: 0.02, opMid: 0.17, opLo: 0.08, opHi: 0.25, bridge: 0.5, txBase: 0, rent: 0, slippageBps: 3 },
  Base: { approve: 0.02, opMid: 0.17, opLo: 0.08, opHi: 0.25, bridge: 0.5, txBase: 0, rent: 0, slippageBps: 3 },
  Solana: { approve: 0, opMid: 0.02, opLo: 0.005, opHi: 0.03, bridge: 0.3, txBase: 0.005, rent: 0.2, slippageBps: 2 },
  Sui: { approve: 0, opMid: 0.02, opLo: 0.005, opHi: 0.03, bridge: 0.3, txBase: 0.005, rent: 0.2, slippageBps: 2 },
  Aptos: { approve: 0, opMid: 0.02, opLo: 0.005, opHi: 0.03, bridge: 0.3, txBase: 0.005, rent: 0.2, slippageBps: 2 },
  "BNB Chain": { approve: 0.05, opMid: 0.38, opLo: 0.15, opHi: 0.6, bridge: 1.0, txBase: 0, rent: 0, slippageBps: 4 },
  Polygon: { approve: 0.02, opMid: 0.13, opLo: 0.05, opHi: 0.2, bridge: 0.5, txBase: 0, rent: 0, slippageBps: 3 },
  Avalanche: { approve: 0.05, opMid: 0.5, opLo: 0.2, opHi: 0.8, bridge: 1.0, txBase: 0, rent: 0, slippageBps: 4 },
};

export const FALLBACK_COST: ChainCost = {
  approve: 0.05, opMid: 0.5, opLo: 0.5, opHi: 0.5, bridge: 1.0, txBase: 0, rent: 0, slippageBps: 5,
};

export function chainCost(chain: string): ChainCost {
  return CHAIN_COSTS[chain] ?? FALLBACK_COST;
}

/** Kategori yang meminjam (butuh borrow cost): lending, CDP, leveraged, restaking loop. */
export function usesBorrow(category: string | null): boolean {
  if (!category) return false;
  const c = category.toLowerCase();
  return (
    c.includes("lending") || c.includes("cdp") || c.includes("leveraged") ||
    c.includes("collateral") || c === "restaking" || c === "liquid restaking"
  );
}

export const FARM_DAYS = 60;
export const BORROW_APR_STABLE = 0.045;
export const BORROW_APR_VOLATILE = 0.07;
export const LOCKUP_APR = 0.03;

export interface FarmCost {
  gasFee: number;
  slippage: number;
  borrow: number;
  lockup: number;
  total: number;
}

/**
 * Biaya farm 60 hari untuk satu tier modal.
 * gasFee = approve + 3x op + bridge (bila multichain) + rent + tx dasar.
 * slippage = tier * bps. borrow = 65% tier * APR * 60/365 (hanya kategori pinjam).
 * lockup = tier * 3% * 60/365 (opportunity cost, terpisah dari gas).
 */
export function computeFarmCost(tier: number, chain: string, chains: string[], category: string | null): FarmCost {
  const cc = chainCost(chain);
  const multi = chains.length > 1;
  const gasFee = cc.approve + 3 * cc.opMid + (multi ? cc.bridge : 0) + cc.rent + cc.txBase;
  const slippage = (tier * cc.slippageBps) / 10000;
  const borrow = usesBorrow(category) ? tier * 0.65 * BORROW_APR_STABLE * (FARM_DAYS / 365) : 0;
  const lockup = tier * LOCKUP_APR * (FARM_DAYS / 365);
  const total = gasFee + slippage + borrow + lockup;
  return { gasFee, slippage, borrow, lockup, total };
}

export function money(n: number): string {
  return "$" + n.toFixed(2);
}
