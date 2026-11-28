// validate-board.mjs — Validator board INDEPENDEN + harness fuzz.
// Ditulis dari nol dari RULES.txt + docs/spec.md §4/§5.5; tidak memakai lib/ repo.
// Pemakaian:
//   node validate-board.mjs <snapshot.json> <board.json>            -> validasi saja
//   node validate-board.mjs <snapshot.json> <board.json> --fuzz     -> validasi + 4 kasus fuzz
// Tanpa Math.random / Date.now. Acak urutan fuzz memakai Mulberry32(seed tetap)
// dan deterministik (bukan "acak liar").
import { readFileSync } from "node:fs";

const [snapPath, boardPath, flag] = process.argv.slice(2);
if (!snapPath || !boardPath) { console.error("usage: node validate-board.mjs <snapshot.json> <board.json> [--fuzz]"); process.exit(2); }
const snap = JSON.parse(readFileSync(snapPath, "utf8"));
const board = JSON.parse(readFileSync(boardPath, "utf8"));
const snapSlugs = new Set(snap.protocols.map((p) => p.slug));
const watch = new Set(snap.watchlist);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Validator isi board. Mengembalikan { ok, failures[], info{} }.
// Sengaja TIDAK mengasumsikan urutan array = urutan rank: semua cek isi
// dilakukan setelah mengurutkan salinan baris menurut rank.
function validateBoard(b, label) {
  const failures = [];
  const info = {};
  const rows = b && Array.isArray(b.rows) ? b.rows : (Array.isArray(b) ? b : null);
  if (!rows) { failures.push("board: rows bukan array"); return { ok: false, failures, info }; }
  info.nRows = rows.length;
  if (rows.length !== 300) failures.push(`board: jumlah baris ${rows.length} != 300`);
  if (rows.length < 100 || rows.length > 4000) failures.push("board: di luar rentang gate 100-4000");

  // watchlist 40/40
  const slugs = new Set();
  let watchHit = 0;
  for (const r of rows) {
    if (typeof r.slug === "string") { slugs.add(r.slug); if (watch.has(r.slug)) watchHit++; }
  }
  info.watchlistHit = watchHit;
  if (watchHit !== 40) failures.push(`coverage: watchlist ${watchHit}/40`);
  for (const w of watch) if (!slugs.has(w)) failures.push(`coverage: watchlist hilang: ${w}`);
  if (slugs.size !== rows.length) failures.push(`board: slug duplikat (unik ${slugs.size} dari ${rows.length})`);

  // rank 1..N unik
  const ranks = rows.map((r) => r.rank);
  const rankSet = new Set(ranks);
  if (rankSet.size !== rows.length) failures.push("sorted_by_value: rank duplikat");
  const sortedRanks = [...ranks].sort((a, b) => a - b);
  for (let i = 0; i < sortedRanks.length; i++) {
    if (sortedRanks[i] !== i + 1) { failures.push(`sorted_by_value: rank ${i + 1} hilang/duplikat (ditemukan ${sortedRanks[i]})`); break; }
  }

  // implied: bulat positif <= 1e14, ada di snapshot, monotonik tak-naik menurut rank, tidak semua sama
  const byRank = [...rows].sort((a, b) => a.rank - b.rank);
  let monoBad = 0, notInt = 0, notInSnap = 0, emptyName = 0;
  const vals = new Set();
  for (let i = 0; i < byRank.length; i++) {
    const r = byRank[i];
    const v = r.implied_value_usd;
    vals.add(v);
    if (!Number.isInteger(v) || !(v >= 1) || v > 100000000000000) notInt++;
    if (typeof r.slug !== "string" || /\s/.test(r.slug) || !snapSlugs.has(r.slug)) notInSnap++;
    if (typeof r.name !== "string" || r.name.trim() === "") emptyName++;
    if (i > 0 && v > byRank[i - 1].implied_value_usd) monoBad++;
  }
  info.impliedMin = Math.min(...byRank.map((r) => r.implied_value_usd));
  info.impliedMax = Math.max(...byRank.map((r) => r.implied_value_usd));
  info.impliedDistinct = vals.size;
  if (notInt) failures.push(`board_file: ${notInt} implied_value_usd bukan bulat positif <=1e14`);
  if (notInSnap) failures.push(`board_file: ${notInSnap} slug tidak ada di snapshot / mengandung whitespace`);
  if (emptyName) failures.push(`board_file: ${emptyName} name kosong`);
  if (monoBad) failures.push(`sorted_by_value: implied naik di ${monoBad} posisi rank`);
  if (vals.size < 2) failures.push("sorted_by_value: semua implied sama");

  // farm steps: 3-12 langkah, 20-600 karakter setelah trim, mengandung "Biaya: $",
  // langkah terakhir = audit (mengandung "Audit" dan "Total biaya")
  let stepCountBad = 0, stepLenBad = 0, stepCostBad = 0, auditBad = 0;
  let worstLen = 0, worstSlug = "";
  for (const r of rows) {
    const steps = r.farm_steps;
    if (!Array.isArray(steps) || steps.length < 3 || steps.length > 12) { stepCountBad++; continue; }
    for (const s of steps) {
      const t = typeof s === "string" ? s.trim() : "";
      if (t.length < 20 || t.length > 600) {
        stepLenBad++;
        if (t.length > worstLen) { worstLen = t.length; worstSlug = r.slug; }
      }
      if (!t.includes("Biaya: $")) stepCostBad++;
    }
    const last = typeof steps[steps.length - 1] === "string" ? steps[steps.length - 1] : "";
    if (!last.includes("Audit") || !last.includes("Total biaya")) auditBad++;
  }
  info.stepLenBad = stepLenBad; info.worstStepLen = worstLen; info.worstStepSlug = worstSlug;
  info.stepCountBad = stepCountBad; info.stepCostBad = stepCostBad; info.auditBad = auditBad;
  if (stepCountBad) failures.push(`farm_steps: ${stepCountBad} baris jumlah langkah di luar 3-12`);
  if (stepLenBad) failures.push(`farm_steps: ${stepLenBad} langkah panjang di luar 20-600 (terpanjang ${worstLen} di ${worstSlug})`);
  if (stepCostBad) failures.push(`farm_steps: ${stepCostBad} langkah tanpa "Biaya: $"`);
  if (auditBad) failures.push(`farm_steps: ${auditBad} baris langkah terakhir bukan audit`);

  // cek tambahan (bukan gate, tapi spec §4.2): lapis 1 pre-token 1-240, lapis 2 bertoken 241-300
  let layerBad = 0;
  for (const r of byRank) {
    const listed = r.token_status === "token-listed";
    if (r.rank <= 240 && listed) layerBad++;
    if (r.rank >= 241 && !listed) layerBad++;
  }
  info.layerBad = layerBad;
  if (layerBad) failures.push(`spec §4.2: ${layerBad} baris melanggar pemisahan lapis pre-token/bertoken`);

  return { ok: failures.length === 0, failures, info };
}

function report(label, res) {
  console.log(`[${label}] ${res.ok ? "LOLOS" : "GAGAL"} — rows=${res.info.nRows ?? "?"} watchlist=${res.info.watchlistHit ?? "? "}/40 implied[min..max]=${res.info.impliedMin ?? "?"}..${res.info.impliedMax ?? "?"} distinct=${res.info.impliedDistinct ?? "?"} stepLenBad=${res.info.stepLenBad ?? "?"} auditBad=${res.info.auditBad ?? "?"} layerBad=${res.info.layerBad ?? "?"}`);
  for (const f of res.failures) console.log(`  - ${f}`);
  return res.ok;
}

const base = validateBoard(board, "asli");
report("board asli", base);

if (flag === "--fuzz") {
  console.log("--- FUZZ ---");
  // (a) acak urutan baris (Fisher-Yates, Mulberry32 seed 20261114) — isi sama, urutan array berubah.
  const shuffled = JSON.parse(JSON.stringify(board));
  {
    const rng = mulberry32(20261114);
    const arr = shuffled.rows;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    const orderChanged = arr.some((r, i) => r.slug !== board.rows[i].slug);
    console.log(`fuzz (a) urutan array berubah: ${orderChanged ? "YA" : "TIDAK (kebetulan sama)"}`);
  }
  const ra = validateBoard(shuffled, "fuzz-a");
  console.log(`fuzz (a) acak urutan baris -> validator ${ra.ok ? "LOLOS (benar: isi valid, urutan array bukan rank)" : "GAGAL (SALAH — validator tidak boleh peduli urutan array)"}`);
  if (!ra.ok) for (const f of ra.failures) console.log(`  - ${f}`);

  // (b) ganti 1 slug watchlist dengan slug lain (pre-token di luar board, ada di snapshot).
  const mutatedB = JSON.parse(JSON.stringify(board));
  {
    const boardSlugs = new Set(mutatedB.rows.map((r) => r.slug));
    const replacement = snap.protocols.find((p) => p.mcap_usd === null && !boardSlugs.has(p.slug));
    const wlRow = mutatedB.rows.find((r) => watch.has(r.slug));
    console.log(`fuzz (b) mengganti watchlist slug "${wlRow.slug}" -> "${replacement.slug}"`);
    wlRow.slug = replacement.slug;
  }
  const rb = validateBoard(mutatedB, "fuzz-b");
  console.log(`fuzz (b) ganti 1 slug watchlist -> validator ${rb.ok ? "LOLOS (SALAH — harus gagal coverage)" : "GAGAL (benar)"}`);
  if (!rb.ok) for (const f of rb.failures) console.log(`  - ${f}`);

  // (c) potong 1 farm step jadi <20 karakter.
  const mutatedC = JSON.parse(JSON.stringify(board));
  {
    const row = mutatedC.rows[0];
    row.farm_steps[1] = "Pendek.";
    console.log(`fuzz (c) memotong farm step baris "${row.slug}" langkah ke-2 menjadi "Pendek." (7 karakter)`);
  }
  const rc = validateBoard(mutatedC, "fuzz-c");
  console.log(`fuzz (c) farm step <20 karakter -> validator ${rc.ok ? "LOLOS (SALAH — harus gagal)" : "GAGAL (benar)"}`);
  if (!rc.ok) for (const f of rc.failures) console.log(`  - ${f}`);

  // (d) duplikasi 1 rank.
  const mutatedD = JSON.parse(JSON.stringify(board));
  {
    mutatedD.rows[1].rank = mutatedD.rows[0].rank;
    console.log(`fuzz (d) menduplikasi rank: baris "${mutatedD.rows[1].slug}" rank diubah ${mutatedD.rows[0].rank} (sama dengan "${mutatedD.rows[0].slug}")`);
  }
  const rd = validateBoard(mutatedD, "fuzz-d");
  console.log(`fuzz (d) duplikasi rank -> validator ${rd.ok ? "LOLOS (SALAH — harus gagal)" : "GAGAL (benar)"}`);
  if (!rd.ok) for (const f of rd.failures) console.log(`  - ${f}`);

  const fuzzOk = ra.ok && !rb.ok && !rc.ok && !rd.ok;
  console.log(`FUZZ RINGKASAN: ${fuzzOk ? "SEMUA KASUS BERPERILAKU BENAR" : "ADA KASUS YANG BERPERILAKU SALAH — lihat di atas"}`);
  process.exit(base.ok && fuzzOk ? 0 : 1);
}
process.exit(base.ok ? 0 : 1);
