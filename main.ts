// main.ts — Token Launch Radar, akun 2 (@reni).
// Node 22, stdlib-only. Membaca snapshot (--input, default /input/snapshot.json),
// menulis board.json + dashboard/data.js + dossier.json ke MAKEFUN_OUTPUT_DIR
// (default /output). Deterministik: tanpa acak liar; tanggal acuan
// satu-satunya adalah as_of snapshot (2026-11-14); seed PRNG 20261114 bila perlu.
// Model final ronde 2: OLS linear logTVL-only (ŷ = a + b·log10(TVL)).
// Perilaku ringkas pasca-build: mencetak ringkasan bench + sha256 tiap output ke stdout.
import { mkdirSync, readdirSync, rmSync, writeFileSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { loadSnapshot, ageDays, hasRecordedToken } from "./lib/snapshot-loader.ts";
import {
  buildTrainingSet, fitLinearLogTvl, predictLinear, chgWinsorBounds,
} from "./lib/valuation-engine.ts";
import { calibrateConformalBand, conformalInterval } from "./lib/conformal-calibrator.ts";
import { scoreLaunchReadiness, airdropPoolUsd, netFarmEvUsd } from "./lib/launch-scorer.ts";
import { computeFarmCost, CHAIN_COSTS } from "./lib/cost-table.ts";
import { buildFarmSteps, assertFarmSteps, priceFarmPlan } from "./lib/farm-planner.ts";
import { selectBoardSlugs, assembleBoardRows, type BoardRowInput } from "./lib/board-assembler.ts";
import { runBench, benchMarkdown, ABLATION_VERIFIED } from "./lib/bench-reporter.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const DEFAULT_TIER = 10000;

function parseArgs(argv: string[]): { input: string } {
  let input = "/input/snapshot.json";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--input" && argv[i + 1]) input = argv[++i];
  }
  return { input };
}

function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Ambil blok "## QC screenshot" dari docs/bench.md yang sudah ada (bila ada),
 *  supaya teks QC yang ditulis manual tidak tertimpa tiap run (wart 28 Nov 2026).
 *  Mengembalikan isi blok tanpa heading, atau undefined bila belum ada. */
function readExistingQc(): string | undefined {
  const benchPath = join(REPO_ROOT, "docs", "bench.md");
  if (!existsSync(benchPath)) return undefined;
  const text = readFileSync(benchPath, "utf8");
  const start = text.indexOf("## QC screenshot");
  if (start < 0) return undefined;
  const after = text.slice(start + "## QC screenshot".length);
  const end = after.search(/\n## /);
  const block = (end < 0 ? after : after.slice(0, end)).trim();
  return block ? block : undefined;
}

/** Hapus ISI direktori output satu per satu; JANGAN pernah hapus direktorinya sendiri. */
function clearOutputDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function main(): void {
  const { input } = parseArgs(process.argv.slice(2));
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  const snap = loadSnapshot(input);
  const asOf = snap.as_of;
  console.log(`snapshot: ${snap.protocols.length} protokol, watchlist ${snap.watchlist.length}, as_of ${asOf}`);

  // 1) Bench OOF model linear (5-fold, fold = index % 5 atas urutan slug).
  const bench = runBench(snap.protocols, asOf);
  console.log(`excluded_nonpositive_mcap: ${bench.excludedNonpositiveMcap}`);
  console.log(`bench OOF: spearman=${bench.oofSpearman.toFixed(3)} mdape=${bench.oofMdape.toFixed(3)} coverage=${bench.oofCoverage.toFixed(3)} R2=${bench.r2Oof.toFixed(3)} intercept=${bench.intercept.toFixed(3)} slope=${bench.slope.toFixed(3)} s=${bench.conformalScale}`);

  // 2) Model final atas seluruh training set: OLS logTVL-only.
  const { rows: trainRows } = buildTrainingSet(snap.protocols);
  const model = fitLinearLogTvl(trainRows);
  const chgBounds = chgWinsorBounds(trainRows);
  const catN = new Map<string, number>();
  for (const r of trainRows) catN.set(r.p.category ?? "null", (catN.get(r.p.category ?? "null") ?? 0) + 1);
  const conf = calibrateConformalBand(bench.oof);

  // 3) Pilih 300 slug board, prediksi + LPS + pool + farm plan tiap baris.
  const boardSlugs = selectBoardSlugs(snap.protocols, snap.watchlist);
  const bySlug = new Map(snap.protocols.map((p) => [p.slug, p]));
  const inputs: BoardRowInput[] = [];
  const detailExtra = new Map<string, { intercept: number; slopeEffect: number }>();
  for (const slug of boardSlugs) {
    const p = bySlug.get(slug)!;
    const logTvl = Math.log10(p.tvl_usd);
    const yhat = predictLinear(logTvl, model);
    const iv = conformalInterval(yhat, logTvl, catN.get(p.category ?? "null") ?? 0, conf);
    const p50 = Math.pow(10, yhat) * p.tvl_usd;
    const p15 = Math.pow(10, iv.q15) * p.tvl_usd;
    const p85 = Math.pow(10, iv.q85) * p.tvl_usd;
    const chgW = p.change_7d === null ? 0 : Math.min(chgBounds.chgHi, Math.max(chgBounds.chgLo, p.change_7d));
    const lps = scoreLaunchReadiness(p, asOf, chgW);
    const { pool } = airdropPoolUsd(p50, lps);
    const cost = computeFarmCost(DEFAULT_TIER, p.chains[0], p.chains, p.category);
    const ev = netFarmEvUsd(pool, DEFAULT_TIER, p.tvl_usd, cost.total);
    const ev15 = netFarmEvUsd(pool * (p15 / p50), DEFAULT_TIER, p.tvl_usd, cost.total).net;
    const ev85 = netFarmEvUsd(pool * (p85 / p50), DEFAULT_TIER, p.tvl_usd, cost.total).net;
    const listed = hasRecordedToken(p);
    const steps = buildFarmSteps(p, {
      tier: DEFAULT_TIER, poolUsd: pool, share: ev.share, netEv: ev.net,
      p15Ev: ev15, p50Ev: ev.net, p85Ev: ev85, p15Usd: p15, p50Usd: p50, p85Usd: p85,
      tokenListed: listed,
    });
    assertFarmSteps(steps, slug);
    inputs.push({
      p, impliedP50: p50, impliedP15: p15, impliedP85: p85,
      multiple: Math.pow(10, yhat), launchScore: lps, poolUsd: pool,
      netEv: ev.net, totalCost: cost.total, farmSteps: steps, ageDays: ageDays(p, asOf),
    });
    detailExtra.set(slug, {
      intercept: model.intercept,
      slopeEffect: model.slope * logTvl,
    });
  }
  const boardRows = assembleBoardRows(inputs, snap.watchlist);
  const board = {
    as_of: asOf,
    model: "linear logTVL-only OLS, split-conformal P15-P85",
    ols_intercept: Math.round(bench.intercept * 1000) / 1000,
    ols_slope: Math.round(bench.slope * 1000) / 1000,
    conformal_scale_s: bench.conformalScale,
    oos: { spearman: bench.oofSpearman, mdape: bench.oofMdape, coverage_p15_p85: bench.oofCoverage },
    rows: boardRows,
  };

  // 4) Tulis output (direktori dibuat dulu, isi lama dihapus per-file).
  clearOutputDir(outDir);
  const boardText = JSON.stringify(board);
  writeFileSync(join(outDir, "board.json"), boardText, "utf8");

  // data.js: kolom render saja + farm lengkap 10 teratas + dekomposisi linear.
  // Baris di-encode sebagai string dipisah "|" (baris dipisah ";") agar hemat byte:
  // slug|name|cat|ch0|nCh|logTvl*10000|p50($1k)|p15r|p85r|lps|poolUsd|st|wl|age|intercept|slopeEffect
  // (net EV & total cost tier $10k tidak disimpan: app.js menghitung ulang dari cost table.)
  // PERBAIKAN PRESISI 28 Nov 2026 (verifikasi ronde 2, cacat SEDANG): field pool
  // dulu "rate" 2 desimal (rate*p50) — galat sampai +6,7% pool untuk LPS di
  // sekitar kelipatan 5 (mis. LPS 50 -> rate 0,075 -> 0,08) sehingga Net EV
  // dashboard menyimpang median 1,97% / maks 7,05% dari board.json. Sekarang
  // pool disimpan EKSAK dalam $ bulat (Math.round(airdrop_pool_usd)) dan
  // logTVL x10000 (galat TVL ~0,01%, dulu x100 ~1,1% — juga memperbaiki
  // selisih TVL panel detail vs langkah farm) serta rasio P15/P85 3 desimal.
  const cats = [...new Set(boardRows.map((r) => r.category ?? "—"))].sort();
  const chainNames = [...new Set(boardRows.map((r) => r.chains[0]))].sort();
  const rowsStr = boardRows.map((r) => {
    const ex = detailExtra.get(r.slug)!;
    const name = r.name.replace(/[|;]/g, " ");
    const fields = [
      r.slug, name, cats.indexOf(r.category ?? "—"), chainNames.indexOf(r.chains[0]), r.chains.length,
      Math.round(Math.log10(r.tvl_usd) * 10000), // logTVL x10000 (galat TVL ~0,01%)
      Math.round(r.implied_value_usd / 1000), // p50 dalam $1k (tampilan membulatkan ke M/B)
      Math.round((r.implied_p15_usd / r.implied_value_usd) * 1000) / 1000,
      Math.round((r.implied_p85_usd / r.implied_value_usd) * 1000) / 1000,
      Math.round(r.launch_score),
      Math.round(r.airdrop_pool_usd), // pool EKSAK $ (bukan rate); app.js pakai langsung
      r.token_status === "token-listed" ? 1 : 0, r.is_watchlist ? 1 : 0,
      r.age_days ?? -1,
      Math.round(ex.intercept * 100) / 100, Math.round(ex.slopeEffect * 100) / 100,
    ];
    return fields.join("|");
  }).join(";");
  const preRows = boardRows.filter((r) => r.token_status === "pre-token");
  const medianP50 = preRows.map((r) => r.implied_value_usd).sort((a, b) => a - b)[Math.floor(preRows.length / 2)];
  // Pre-token mengikuti aturan baru: tidak punya symbol/mcap/gecko_id (342 protokol).
  const preTvl = snap.protocols.filter((p) => !hasRecordedToken(p)).reduce((a, p) => a + p.tvl_usd, 0);
  const watchTvl = snap.watchlist.reduce((a, s) => a + bySlug.get(s)!.tvl_usd, 0);
  // topFarm: farm lengkap untuk 10 teratas view default (watchlist + sort Risk-Adjusted EV
  // tier $10k, sama seperti yang dirender app.js di t=0) + board rank #1. Kunci = board rank.
  const raev = (r: (typeof boardRows)[number]): number => {
    const ev = r.net_farm_ev_usd;
    return ev / Math.max((r.implied_p85_usd - r.implied_p15_usd) / r.implied_value_usd, 0.05);
  };
  const defaultTop = boardRows
    .filter((r) => r.is_watchlist)
    .sort((a, b) => raev(b) - raev(a) || a.slug.localeCompare(b.slug))
    .slice(0, 10);
  const topFarm: Record<string, string[]> = {};
  for (const r of defaultTop) topFarm[String(r.rank)] = r.farm_steps;
  topFarm["1"] = boardRows[0].farm_steps;
  const costsCompact: Record<string, number[]> = {};
  for (const [name, c] of Object.entries(CHAIN_COSTS)) {
    costsCompact[name] = [c.approve, c.opMid, c.bridge, c.txBase, c.rent, c.slippageBps];
  }
  const dataObj = {
    meta: {
      asOf, n: snap.protocols.length, watch: "40/40",
      spearman: Math.round(bench.oofSpearman * 1000) / 1000,
      mdape: Math.round(bench.oofMdape * 1000) / 1000,
      coverage: Math.round(bench.oofCoverage * 1000) / 1000,
      a: Math.round(bench.intercept * 1000) / 1000,
      b: Math.round(bench.slope * 1000) / 1000,
      s: bench.conformalScale,
      globalMean: Math.round(model.globalMean * 1000) / 1000,
      medianP50, preTvl, watchTvl,
      // Ablasi varian non-final (angka OOF riil, verify/exp-round2.mjs):
      // [OLS fitur-lengkap sp/md/cov, shrinkage+kNN sp/md/cov, shrinkage saja sp/md/cov]
      abl: [
        ABLATION_VERIFIED.olsFull.spearman, ABLATION_VERIFIED.olsFull.mdape, ABLATION_VERIFIED.olsFull.coverage,
        ABLATION_VERIFIED.shrinkKnn.spearman, ABLATION_VERIFIED.shrinkKnn.mdape, ABLATION_VERIFIED.shrinkKnn.coverage,
        ABLATION_VERIFIED.shrinkOnly.spearman, ABLATION_VERIFIED.shrinkOnly.mdape, ABLATION_VERIFIED.shrinkOnly.coverage,
      ],
      fallback: [0.05, 0.5, 1.0, 0, 0, 5],
    },
    cats, chains: chainNames, costs: costsCompact,
    // borrowCats DIHAPUS 28 Nov 2026: app.js kini memakai logika substring yang
    // sama persis dengan usesBorrow() di lib/cost-table.ts (bukan daftar exact
    // match — daftar lama melewatkan "CDP Manager" dan "Collateral Markets",
    // sehingga biaya borrow $48,08 hilang di dashboard untuk 2 baris itu).
    rows: rowsStr,
    topFarm,
  };
  const dataJs = "window.RADAR=" + JSON.stringify(dataObj) + ";";
  mkdirSync(join(outDir, "dashboard"), { recursive: true });
  writeFileSync(join(outDir, "dashboard", "data.js"), dataJs, "utf8");
  // Salin dashboard statis (tanpa data.js lama) + screenshots.
  for (const f of ["index.html", "style.css", "app.js"]) {
    copyFileSync(join(REPO_ROOT, "dashboard", f), join(outDir, "dashboard", f));
  }
  mkdirSync(join(outDir, "screenshots"), { recursive: true });
  const shotDir = join(REPO_ROOT, "screenshots");
  if (existsSync(shotDir)) {
    for (const f of readdirSync(shotDir)) {
      // Hanya gambar yang disalin: buildDossier menolak file non-PNG/JPEG
      // di screenshots/ (mis. shot-summary.json milik shot.py).
      if (!/\.(png|jpe?g)$/i.test(f)) continue;
      copyFileSync(join(shotDir, f), join(outDir, "screenshots", f));
    }
  }

  // 5) Dossier via vendor (byte-identik dengan buildDossier).
  // PERBAIKAN VERIFIKASI 28 Nov 2026: buildDossier MENGEMBALIKAN byte dossier
  // (Uint8Array) dan TIDAK menulis dossier.json sendiri — main.ts versi builder
  // memanggilnya lalu langsung readFileSync dossier.json sehingga selalu
  // ENOENT (exit 1) dan gate dossier_matches tidak pernah bisa lolos.
  // Perbaikan: tulis byte yang dikembalikan ke dossier.json.
  let dossierBytes = 0;
  try {
    const dossierBuf = buildDossier(outDir, { text_max_bytes: 65536 });
    writeFileSync(join(outDir, "dossier.json"), dossierBuf);
    dossierBytes = readFileSync(join(outDir, "dossier.json")).length;
    if (dossierBytes > 1.5 * 1024 * 1024) throw new Error(`dossier ${dossierBytes} byte > 1,5 MiB`);
  } catch (e) {
    if (process.env.MAKEFUN_SKIP_DOSSIER === "1") {
      console.log(`dossier dilewati (uji lokal): ${(e as Error).message}`);
    } else {
      throw e;
    }
  }

  // 6) docs/bench.md di repo (angka riil) + ringkasan stdout.
  const dashBytes = ["index.html", "style.css", "app.js", "data.js"]
    .reduce((a, f) => a + readFileSync(join(outDir, "dashboard", f)).length, 0);
  const hashes: Record<string, string> = {
    "board.json": sha256File(join(outDir, "board.json")),
    "data.js": sha256Text(dataJs),
    "dossier.json": dossierBytes ? sha256File(join(outDir, "dossier.json")) : "-",
  };
  const secs = 0; // wall time diukur di luar program (perintah time); tanpa jam dinding di kode.
  const benchMd = benchMarkdown(bench, asOf, {
    nPre: snap.protocols.filter((p) => !hasRecordedToken(p)).length,
    preTvl, watchTvl, medianImpliedPre: medianP50,
    boardBytes: boardText.length, dashBytes, dossierBytes, hashes, runSeconds: [secs],
    qc: readExistingQc(),
  });
  writeFileSync(join(REPO_ROOT, "docs", "bench.md"), benchMd, "utf8");
  console.log(`rows=300 watchlist=40/40 board=${boardText.length}B dashboard_src=${dashBytes}B dossier=${dossierBytes}B`);
  console.log(`sha256 board.json ${hashes["board.json"]}`);
  console.log(`sha256 data.js ${hashes["data.js"]}`);
  console.log(`sha256 dossier.json ${hashes["dossier.json"]}`);
  console.log(`output=${outDir} (wall time diukur dengan perintah time di luar program)`);
}

main();
