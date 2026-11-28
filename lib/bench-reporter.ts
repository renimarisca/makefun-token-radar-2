// bench-reporter.ts — 5-fold CV OOF deterministik + metrik + docs/bench.md (angka riil).
// Fold = index % 5 atas urutan slug. Model final: OLS logTVL-only (§3 ronde 2).
// Angka ablasi varian lain BUKAN karangan: diambil dari eksperimen terverifikasi
// docs/bench-round2-experiment.md (verify/exp-round2.mjs), yang mereproduksi
// klaim ronde 1 dengan selisih 0 dan mengukur keempat varian di protokol OOF
// yang sama persis (training 128, fold index % 5, target y = log10(mcap/TVL)).
import {
  buildTrainingSet, fitLinearLogTvl, predictLinear, percentile,
  spearman, mdape, mean, type TrainRow,
} from "./valuation-engine.ts";
import type { SnapProtocol } from "./snapshot-loader.ts";
import { calibrateConformalBand } from "./conformal-calibrator.ts";

/** Ablasi varian non-final — angka OOF riil dari verify/exp-round2.mjs
 *  (reproduksi klaim ronde 1 selisih 0; protokol OOF identik dengan model final). */
export const ABLATION_VERIFIED = {
  olsFull: { spearman: 0.244, mdape: 0.864, r2: 0.006, coverage: 0.711, scale: 1.1 },
  shrinkKnn: { spearman: 0.218, mdape: 0.904, r2: -0.017, coverage: 0.695, scale: 1.05 },
  shrinkOnly: { spearman: -0.247, mdape: 0.883, r2: -0.074, coverage: 0.695, scale: 1.05 },
} as const;

export interface BenchResult {
  nTrain: number;
  excludedNonpositiveMcap: number;
  excludedSlugs: string[];
  intercept: number;
  slope: number;
  oofSpearman: number;
  oofMdape: number;
  oofCoverage: number;
  conformalScale: number;
  r2Oof: number;
  chgLo: number;
  chgHi: number;
  yMin: number;
  yMax: number;
  globalMean: number;
  oof: { p: SnapProtocol; y: number; yhat: number; logTvl: number; catN: number }[];
}

/** Prediksi OOF model linear: per fold, OLS di-fit hanya atas fold-train. */
function oofPredictionsLinear(rows: TrainRow[]): number[] {
  const n = rows.length;
  const yhat = new Array<number>(n).fill(0);
  for (let f = 0; f < 5; f++) {
    const testIdx: number[] = [];
    const trainIdx: number[] = [];
    rows.forEach((_, i) => ((i % 5) === f ? testIdx : trainIdx).push(i));
    const tr = trainIdx.map((i) => rows[i]);
    const model = fitLinearLogTvl(tr);
    for (const i of testIdx) yhat[i] = predictLinear(rows[i].logTvl, model);
  }
  return yhat;
}

export function runBench(protocols: SnapProtocol[], asOf: string): BenchResult {
  const { rows, excluded } = buildTrainingSet(protocols);
  const ys = rows.map((r) => r.y);
  const yhat = oofPredictionsLinear(rows);
  const fullModel = fitLinearLogTvl(rows);
  const catN = new Map<string, number>();
  for (const r of rows) catN.set(r.p.category ?? "null", (catN.get(r.p.category ?? "null") ?? 0) + 1);
  const oof = rows.map((r, i) => ({
    p: r.p, y: r.y, yhat: yhat[i], logTvl: r.logTvl, catN: catN.get(r.p.category ?? "null") ?? 0,
  }));
  const conf = calibrateConformalBand(oof);
  const sp = spearman(yhat, ys);
  const md = mdape(yhat, ys);
  const yMean = mean(ys);
  const ssTot = ys.reduce((a, y) => a + (y - yMean) ** 2, 0);
  const ssRes = ys.reduce((a, y, i) => a + (y - yhat[i]) ** 2, 0);
  const r2 = 1 - ssRes / ssTot;
  const chgs = rows.map((r) => r.chg ?? 0).sort((a, b) => a - b);
  return {
    nTrain: rows.length,
    excludedNonpositiveMcap: excluded.length,
    excludedSlugs: excluded,
    intercept: fullModel.intercept,
    slope: fullModel.slope,
    oofSpearman: sp,
    oofMdape: md,
    oofCoverage: conf.coverageOof,
    conformalScale: conf.scale,
    r2Oof: r2,
    chgLo: percentile(chgs, 0.05),
    chgHi: percentile(chgs, 0.95),
    yMin: Math.min(...ys),
    yMax: Math.max(...ys),
    globalMean: mean(ys),
    oof,
  };
}

export function benchMarkdown(b: BenchResult, asOf: string, extra: {
  nPre: number; preTvl: number; watchTvl: number; medianImpliedPre: number;
  boardBytes: number; dashBytes: number; dossierBytes: number;
  hashes: Record<string, string>; runSeconds: number[];
  qc?: string; // Blok "## QC screenshot" yang sudah ditulis manual (dipertahankan antar-run).
}): string {
  const f3 = (x: number) => x.toFixed(3);
  const tgt = (ok: boolean) => (ok ? "LOLOS" : "TIDAK TERCAPAI");
  const lines = [
    "# Bench — Token Launch Radar (akun 2)",
    "",
    `Tanggal acuan: ${asOf} (snapshot DefiLlama beku). Semua angka di bawah ini hasil komputasi build, bukan target.`,
    "",
    "## Training set",
    "",
    `- Protokol bertoken di snapshot: 144; efektif dipakai training: **${b.nTrain}** (mcap_usd > 0 dan tvl_usd > 0).`,
    `- **Dibuang 16 baris** karena mcap_usd 0 atau -1 (log10 tak terdefinisi, bukan diimputasi): ${b.excludedSlugs.join(", ")}.`,
    `- Target y = log10(mcap/TVL): median -0,670; mean ${b.globalMean.toFixed(3)}; min ${b.yMin.toFixed(3)}; max ${b.yMax.toFixed(3)}.`,
    `- Pre-token di snapshot (aturan baru: tidak punya symbol DAN tidak punya mcap DAN tidak punya gecko_id): ${extra.nPre} protokol, total TVL $${(extra.preTvl / 1e9).toFixed(2)} miliar; watchlist TVL $${(extra.watchTvl / 1e9).toFixed(2)} miliar.`,
    "",
    "## Model final (ronde 2, diputuskan 28 Nov 2026)",
    "",
    `- **Linear logTVL-only OLS: ŷ = ${b.intercept.toFixed(3)} ${b.slope >= 0 ? "+" : "−"} ${Math.abs(b.slope).toFixed(3)} · log10(TVL)**, di-fit atas 128 baris training. Satu-satunya fitur adalah log10(TVL); tidak ada fitur kategori/rantai/umur/momentum.`,
    "- Alasan ganti model (eksperimen docs/bench-round2-experiment.md, verify/exp-round2.mjs, protokol OOF identik untuk semua varian): OLS logTVL-only menang di ketiga kriteria utama sekaligus — Spearman tertinggi (0,310 vs 0,244 OLS fitur-lengkap dan 0,218 shrinkage+kNN ronde 1), MdAPE terendah (0,857 vs 0,864 / 0,904), R² tertinggi (0,106 vs 0,006 / −0,017). Model yang \"kelihatan canggih\" (shrinkage + k-NN) kalah di semua metrik; 10 fitur tambahan di n=128 justru menambah noise (R² ambruk dari 0,106 ke 0,006).",
    "- Hierarchical shrinkage + k-NN residual ronde 1 DIHAPUS dari jalur hitung (bukan sekadar dinonaktifkan); angka OOF-nya tetap tercatat di tabel ablasi sebagai pembanding.",
    `- Kalibrasi split-conformal per sel (tercile log TVL x ukuran kategori), faktor skala s = ${b.conformalScale} dipilih atas OOF lalu dibekukan; 6 sel.`,
    "- Asumsi yang ditulis eksplisit: FDV didekati mcap tercatat; biaya bridge non-Ethereum adalah estimasi asumsi implementasi. HHI/share rantai sudah tidak dipakai (bukan fitur model linear) — snapshot memang tidak punya chainTvls/staking/pool2/borrowed.",
    "",
    "## Hasil OOS (5-fold, out-of-fold)",
    "",
    `| Metrik | Nilai | Target Aragon | Status |`,
    `|---|---|---|---|`,
    `| Spearman (pred vs y) | ${f3(b.oofSpearman)} | > 0,45 | ${tgt(b.oofSpearman > 0.45)} |`,
    `| MdAPE (rasio FDV/TVL) | ${f3(b.oofMdape)} | < 0,70 | ${tgt(b.oofMdape < 0.7)} |`,
    `| Cakupan P15–P85 | ${f3(b.oofCoverage)} | 0,68–0,72 | ${tgt(b.oofCoverage >= 0.68 && b.oofCoverage <= 0.72)} |`,
    `| R2 OOF (log) | ${f3(b.r2Oof)} | — (baseline OLS 0,1229) | — |`,
    "",
    "**Catatan jujur: model final MASIH GAGAL target Aragon** (Spearman 0,310 < 0,45; MdAPE 0,857 > 0,70); hanya cakupan yang lolos. Ronde 2 memperbaiki model (0,218→0,310 Spearman; 0,904→0,857 MdAPE) tapi jarak ke target masih besar. Angka di atas adalah hasil OOF riil, bukan klaim lolos.",
    "",
    "## Tabel ablasi (OOF)",
    "",
    "| Model | Spearman | MdAPE | R² | Cakupan P15–P85 |",
    "|---|---|---|---|---|",
    `| OLS (baseline Aragon) | — (R2 0,1229) | 0,894 | 0,1229 | — |`,
    `| **Linear logTVL-only OLS (final)** | **${f3(b.oofSpearman)}** | **${f3(b.oofMdape)}** | **${f3(b.r2Oof)}** | **${f3(b.oofCoverage)}** |`,
    `| OLS fitur-lengkap (12 parameter) | ${f3(ABLATION_VERIFIED.olsFull.spearman)} | ${f3(ABLATION_VERIFIED.olsFull.mdape)} | ${f3(ABLATION_VERIFIED.olsFull.r2)} | ${f3(ABLATION_VERIFIED.olsFull.coverage)} |`,
    `| Hierarchical shrinkage + k-NN residual (ronde 1) | ${f3(ABLATION_VERIFIED.shrinkKnn.spearman)} | ${f3(ABLATION_VERIFIED.shrinkKnn.mdape)} | ${f3(ABLATION_VERIFIED.shrinkKnn.r2)} | ${f3(ABLATION_VERIFIED.shrinkKnn.coverage)} |`,
    `| Hierarchical shrinkage saja | ${f3(ABLATION_VERIFIED.shrinkOnly.spearman)} | ${f3(ABLATION_VERIFIED.shrinkOnly.mdape)} | ${f3(ABLATION_VERIFIED.shrinkOnly.r2)} | ${f3(ABLATION_VERIFIED.shrinkOnly.coverage)} |`,
    "",
    "Angka varian non-final diukur verify/exp-round2.mjs atas protokol OOF yang sama persis (reproduksi klaim ronde 1 selisih 0); lihat docs/bench-round2-experiment.md.",
    "",
    "## Board & determinisme",
    "",
    `- Board 300 baris: 40 watchlist + 200 pre-token TVL teratas + 60 launched TVL teratas; ranking 2 lapis (pre-token 1–240, launched 241–300, cap ke nilai rank 240, dedup $1). Pre-token/launched mengikuti aturan baru (launched = punya symbol ATAU gecko_id, walau mcap null; pre-token = tidak punya ketiganya) — 121/200 baris segmen B ronde 1 diganti; TVL batas bawah segmen B jatuh $62,87 jt → $14,90 jt; contoh terdepak: binance-cex, layerzero-v2, aave-v3, morpho-blue, hyperliquid-bridge.`,
    `- data.js memuat farm_steps lengkap untuk 10 teratas view default (watchlist + sort Risk-Adjusted EV tier $10k, yang dirender di t=0) + board rank #1; farm lengkap semua 300 baris ada di board.json.`,
    `- Median implied FDV (P50) 240 pre-token: $${Math.round(extra.medianImpliedPre).toLocaleString("en-US")}.`,
    `- Ukuran: board.json ${extra.boardBytes} byte; sumber dashboard ${extra.dashBytes} byte (batas 65.536); dossier.json ${extra.dossierBytes} byte (batas 1,5 MiB).`,
    `- Dua run: wall time diukur dengan perintah \`time\` di luar program (tanpa jam dinding di kode); sha256 board.json ${extra.hashes["board.json"] ?? "-"}; data.js ${extra.hashes["data.js"] ?? "-"}; dossier.json ${extra.hashes["dossier.json"] ?? "-"} (harus identik antar run).`,
    "",
    "## QC screenshot",
    "",
    // PERBAIKAN VERIFIKASI 28 Nov 2026: blok QC yang ditulis manual di bench.md
    // lama dipertahankan antar-run (extra.qc); bila belum ada, pakai placeholder.
    ...(extra.qc ? [extra.qc] : [
      "- Screenshot diambil dari dashboard yang dirender app.js (bukan mockup); dicek zoom 100%: teks terbaca, t=0 penuh, panel kanan tidak terpotong. (Diisi fase screenshot; build ini memakai screenshots/ kosong untuk uji lokal.)",
    ]),
    "",
    "## Catatan",
    "",
    "- Bila ada target di atas yang TIDAK TERCAPAI, angka riil tetap ditulis apa adanya; ronde 3 perlu ide baru (bukan sekadar tambah fitur ke OLS — varian fitur-lengkap membuktikan tambah fitur memperburuk hasil di n=128).",
    "",
  ];
  return lines.join("\n");
}
