# SPEC — Token Launch Radar, akun 2 (@reni)
## Kompetisi: token-radar-01 · Pot $1.325 · Deadline 14 Des 2026 17:00 WIB

> Status dokumen: **SPESIFIKASI DESAIN — fase implementasi wajib mengikuti dokumen ini.**
> Sumber yang dipakai: `RULES.txt`, `input/README.md`, `aragon-tokenradar-rebuild-20261128.md`
> (spesifikasi Aragon, 28 Nov 2026 21:31 WIB), dan skill `makefun_bounty_submission`.
> **LARANGAN YANG TETAP BERLAKU DI FASE IMPLEMENTASI:** jangan pernah membaca,
> membuka, atau menyalin apa pun dari `~/workspace/makefun-token-radar/` (build akun 1),
> dari chat arena.ai mana pun, atau dari file `starter/` di kit (`main.ts`,
> `lib/model.ts`, `dashboard/*`). `vendor/makefun-board.ts` hanya di-`cp` apa adanya
> dari kit starter **tanpa dibaca**. Desain di bawah ini diturunkan dari RULES +
> spec Aragon saja, supaya arsitektur, nama fungsi/variabel, CSS, dan wording dossier
> benar-benar berbeda dari akun 1. Pelanggaran = risiko diskualifikasi kedua akun.

---

## 0. Ringkasan satu paragraf (untuk juri & implementor)

Radar ini menjawab: *kalau sebuah protokol yang belum punya token akhirnya
meluncurkan token hari ini, dengan rekam jejak TVL-nya yang sekarang, berapa
nilai token itu — dan apa yang harus dilakukan pembaca untuk farming sebelum
peluncuran?* Jawabannya bukan tebakan nama, melainkan model statistik
(OLS linear logTVL-only, ronde 2) yang dilatih pada 128 protokol bertoken
di snapshot yang sama, dikalibrasi dengan conformal prediction, diranking
dalam board ~300 baris, dan disajikan dalam dashboard master-detail yang
sudah terbuka penuh di t=0. Protokol yang tokennya sudah tercatat tetap
tampil sebagai pembanding, tapi **diranking terpisah di bawah pre-token
dan diberi label jelas "token sudah tercatat"** (kriteria juri #2).

## 1. Fakta snapshot (terverifikasi dari `input/snapshot.json`, 28 Nov 2026)

| Fakta | Nilai |
|---|---|
| `as_of` | 2026-11-14 |
| `floor_usd` | $50.000.000 |
| Protokol total | 758 (semua TVL ≥ $5.000.000, terurut `slug`) |
| Watchlist | 40 slug (TVL ≥ floor, tanpa token tercatat, bukan wrapped/staked/bridge) |
| Bertoken (`mcap_usd != null`) | 144 |
| **Bertoken yang bisa dipakai training** (`mcap_usd > 0` dan `tvl_usd > 0`) | **128** — 16 baris bertoken punya `mcap_usd` 0 atau −1 (contoh: `ailayer-farm`, `autofarm`, `autofinance`, `blazestake`, `cvault-finance`) dan **wajib dibuang dari training**, bukan di-`log10` (akan `NaN`) |
| Launched — punya `symbol` ATAU `gecko_id` (walau `mcap` null) | 416 |
| Pre-token (aturan baru ronde 2: TIDAK punya `symbol` DAN TIDAK punya `mcap` DAN TIDAK punya `gecko_id`) | 342 (aturan lama `mcap==null` memberi 614 — salah mengklasifikasi 272 protokol bersymbol-tanpa-mcap, mis. `aave-v3` dengan TVL $14,36 Miliar) |
| Total TVL pre-token (aturan baru) | $135,80 miliar (median pre-token $28,5 jt; aturan lama: $373,52 miliar, median $34,4 jt) |
| Total TVL watchlist | $12,93 miliar |
| Kategori watchlist terbesar | Risk Curators 12, RWA 7, Onchain Capital Allocator 3, Basis Trading 2, Lending 2, Chain 2, Yield 2, sisanya 1-an (Restaking, Dexs, CeDeFi, Insurance, Payments, Governance Incentives, Staking Pool, Stablecoin Wrapper, Collateral Markets, CDP) |
| Kategori pre-token terbesar | Dexs 88, Liquid Staking 67, Lending 60, Bridge 47, CEX 45, Risk Curators 38 |
| Rantai terbanyak | Ethereum 424, Arbitrum 188, Binance 178, Base 176, Solana 152, Avalanche 125, Polygon 122, Optimism 117 |
| `listed_at` null (pre-token) | 75 · `change_7d` null (pre-token) | 4 |
| Target mentah y = log10(mcap/TVL), 128 baris latih | median −0,67 · mean −0,65 · P15 −1,504 · P85 +0,219 · min −3,599 · max +2,602 |

**Aturan bahasa (dari RULES):** selalu tulis "mencatat / tidak mencatat token"
berdasarkan `gecko_id`/`symbol`/`mcap_usd`, **jangan pernah** tulis "tidak punya
token" — DefiLlama bisa saja tidak mencatat token yang sebenarnya ada.

---

## 2. Ringkas aturan gate (7 baris scorer — SEMUA harus lolos, kalau tidak entry = 0)

| # | Baris gate | Syarat persis | Cara lolos di implementasi |
|---|---|---|---|
| 1 | `dashboard_files` | `dashboard/` berisi `index.html` + ≥1 `.css` + ≥1 `.js`; ≤400 file, ≤4 MiB total; nama file hanya huruf/angka/`._-`, 1–128 karakter, tidak diawali `.`/`-`, tidak ada direktori berawalan `.`; **tidak ada `http://`/`https://` di nilai atribut HTML (termasuk `<a href>`), isi `<style>`, import `<script>`, file CSS, atau import/require/dynamic-import JS** (teks terlihat & komentar boleh mengandung URL) | Lihat §7. Tidak ada font/CDN/library eksternal. Semua aset inline. |
| 2 | `board_file` | `board.json` objek UTF-8 dengan `rows` array (bare array juga dibaca), **100–4.000 baris**, ≤8 MiB. Tiap baris: `slug` (1–128 karakter, tanpa whitespace, unik, ada di snapshot), `name` non-empty, `rank` bilangan bulat positif, `implied_value_usd` bilangan bulat positif ≤ 100.000.000.000.000, `farm_steps` array. Board dengan ≥2 baris yang semua `implied_value` sama = ditolak | Board 300 baris (§4). Validasi skema sebelum tulis file. |
| 3 | `sorted_by_value` | `rank` persis 1..N masing-masing sekali; `implied_value_usd` **tidak naik** seiring rank naik (rank 1 = paling bernilai); tidak semua sama | §4.3: urutkan, bulatkan ke dolar bulat, tie-break `slug`, lalu *cap* + deduplikasi $1 (§4.3 langkah 5–6). |
| 4 | `coverage` | **Semua 40 slug watchlist** ada di `rows` (`min_watchlist_coverage` = 1) | Watchlist dipaksa masuk di §4.1 sebelum filter kualitas apa pun; assertion di akhir build. |
| 5 | `farm_steps` | Tiap baris: **3–12 string, masing-masing 20–600 karakter setelah trim** | §5.5: clamp + assertion per langkah sebelum tulis `board.json`. |
| 6 | `screenshots` | `screenshots/` berisi **3–4 gambar**, tiap file ≤512 KiB, PNG/JPEG utuh, **sisi panjang ≤1440 px, sisi pendek ≥800 px** | 3 screenshot 1440×900 (§8). Target ukuran file 300–350 KiB per file (3 × 512 KiB = dossier membengkak). |
| 7 | `dossier_matches` | `dossier.json` **byte-identik** dengan hasil `buildDossier('/output', {text_max_bytes: 65536})` dari `dashboard/` + `screenshots/`, dan **≤1,5 MiB** | `main.ts` wajib memanggil `buildDossier` persis seperti itu; jangan menulis `dossier.json` manual. |

**Batas runtime program:** `main.ts` Node 22, **stdlib-only** (tidak ada install),
1 CPU / 1024 MB / 120 detik per run, tanpa network, `/bot` read-only, `/output`
writable. **Dua run harus byte-identik.** Lihat §9 determinisme.

**Batas sumber dashboard:** total sumber dashboard yang masuk dossier ≤ **65.536
byte** (`text_max_bytes`). Artinya `index.html + style.css + app.js + data.js`
**gabungan harus ≤ ~60 KiB** (sisakan margin ±5 KiB untuk header dossier).
Konsekuensi: `data.js` TIDAK boleh memuat 300 baris lengkap dengan farm steps
panjang — data.js hanya memuat kolom yang dirender + ringkasan farm (biaya total,
langkah pertama, jumlah langkah); teks farm lengkap hidup di `board.json`, bukan
di dashboard. Budget byte per file (target): `index.html` ≤ 14 KiB,
`style.css` ≤ 12 KiB, `app.js` ≤ 16 KiB, `data.js` ≤ 18 KiB. Ukur dengan
`wc -c` di checklist (§10).

---

## 3. Model valuasi (ikuti Aragon — prioritas #1)

### 3.1 Target & training set

- **Target:** `y = log10(FDV / TVL)`, dengan FDV didekati `mcap_usd`
  (snapshot tidak punya kolom FDV; ini harus ditulis eksplisit di dashboard
  sebagai asumsi: *"FDV ≈ mcap tercatat DefiLlama"*).
- **Training set:** 144 protokol bertoken (`mcap_usd != null`) → **128 baris
  efektif** setelah membuang 16 baris `mcap_usd ≤ 0` atau `tvl_usd ≤ 0`.
  Buang dengan log eksplisit di stdout build (`excluded_nonpositive_mcap: 16`).
  Jangan imputasi mcap 0.
- **Baseline yang harus dikalahkan (Aragon):** OLS R² = 0,1229, MdAPE = 0,894.
  Target bench OOS (§3.6): **Spearman > 0,45 · MdAPE < 0,70 ·
  cakupan P15–P85 0,68–0,72**.
- **KEPUTUSAN RONDE 2 (28 Nov 2026, sudah diputuskan parent):** model final
  diganti ke **OLS linear logTVL-only** (§3.2). Eksperimen
  `docs/bench-round2-experiment.md` (`verify/exp-round2.mjs`, protokol OOF
  identik untuk semua varian) membuktikan OLS logTVL-only menang di ketiga
  kriteria utama sekaligus: Spearman 0,310 (vs 0,244 OLS fitur-lengkap dan
  0,218 shrinkage+kNN ronde 1), MdAPE 0,857 (vs 0,864 / 0,904), R² 0,106
  (vs 0,006 / −0,017). **Jujur: pemenang pun MASIH GAGAL target Aragon**
  (Spearman < 0,45; MdAPE > 0,70); hanya cakupan yang lolos. Angka riil
  ditulis apa adanya di `docs/bench.md` dan di dashboard — jangan dikarang.

### 3.2 Model final (ronde 2) — OLS linear logTVL-only

Satu-satunya penjelas adalah `log10(TVL)`:

```
ŷ = a + b · log10(TVL)          (OLS rumus tertutup atas 128 baris training)
ŷ_final = clip(ŷ, [min(y_train) − 0,5 ; max(y_train) + 0,5])
        = clip(ŷ, [−4,099 ; +3,102])
```

- Koefisien training penuh (hasil komputasi build, bukan hardcode):
  `a ≈ 3,025`, `b ≈ −0,478` — multiple FDV/TVL **turun** seiring TVL naik
  (protokol raksasa dinilai lebih murah relatif terhadap TVL-nya).
- Clip adalah pengaman ekstrapolasi; pada data ini clip tidak pernah
  mengikat (ŷ board berada di [−2,26 ; −0,40]).
- Tidak ada fitur kategori/rantai/umur/momentum di model — kategori dan
  rantai hanya dipakai untuk: (a) sel ketidakpastian conformal (§3.6),
  (b) komponen LPS (§3.7), (c) playbook farm (§5.2). Jangan klaim model
  "mempertimbangkan kategori" — model linear tidak melakukannya.
- Label lama *"kategori tanpa pembanding bertoken — estimasi memakai prior
  global"* DIHAPUS (tidak lagi relevan: tidak ada prior kategori di model ini).

### 3.3 Yang DITOLAK ronde 2 (dengan angka OOF, bukan opini)

| Pendekatan | Spearman | MdAPE | R² | Alasan ditolak |
|---|---|---|---|---|
| OLS fitur-lengkap (12 parameter: logTVL, logTVL², HHI proxy, n_chains, 5 share biner, chg7 winsorized, log umur) | 0,244 | 0,864 | 0,006 | 10 fitur tambahan di n=128 menambah noise; R² ambruk 0,106 → 0,006 |
| Hierarchical shrinkage (k=20) + k-NN residual (k=15) — ronde 1 | 0,218 | 0,904 | −0,017 | Kalah di semua metrik dari OLS logTVL-only |
| Hierarchical shrinkage saja (k=20) | −0,247 | 0,883 | −0,074 | Spearman negatif — lebih buruk dari prior global |
| GBDT / decision-tree ensemble | — | — | — | n latih hanya 128 — tree mudah overfit, butuh tuning stokastik; OLS deterministik dan koefisiennya bisa dibaca juri |

Semua angka OOF di atas diukur `verify/exp-round2.mjs` atas protokol OOF
yang sama persis (training 128, fold = index % 5 atas urutan slug);
reproduksi klaim ronde 1 selisih 0. Lihat `docs/bench-round2-experiment.md`.

### 3.4 Fitur — hanya logTVL (dan apa yang TIDAK tersedia)

| # | Fitur | Status ronde 2 |
|---|---|---|
| F1 | `log_tvl` = `log10(tvl_usd)` | **SATU-SATUNYA fitur model** |
| F2–F12 | logTVL², HHI proxy, n_chains, share rantai, chg7, umur, dummy kategori | Tidak dipakai model (diuji di varian OLS fitur-lengkap §3.3 — kalah). `change_7d` winsorized (persentil 5–95 training) tetap dipakai **hanya** untuk komponen momentum LPS (§3.7), bukan untuk prediksi ŷ |

**Ketersediaan fitur — dokumentasi wajib:** snapshot hanya punya 10 field
(`slug, name, category, chains, tvl_usd, change_7d, mcap_usd, listed_at,
gecko_id, symbol`). **TIDAK ada** `staking` / `pool2` / `borrowed` /
`chainTvls`, sehingga fitur "split TVL non-organik" **tidak tersedia dan
tidak dipakai** — tidak ada field yang dikarang.

### 3.5 Validasi — 5-fold CV deterministik, tanpa acak liar

- Fold assignment: urutkan 128 baris latih by `slug`, lalu
  `fold = index % 5` (deterministik, stratified-ish lewat urutan slug; bukan
  `Math.random`). Alternatif yang diizinkan: hash FNV-1a atas `slug` mod 5.
  Pilih SATU, catat di bench.
- Semua yang butuh acak (bila ada) memakai **Mulberry32(seed = 20261114)**
  — seed = tanggal `as_of` (2026-11-14). **Dilarang:** `Math.random()`,
  `Date.now()`, iterasi `Map`/objek yang urutannya tergantung async.
- `ŷ` linear untuk tiap baris latih dihitung **out-of-fold** (OLS fold-nya
  tidak melihat baris itu) — ini yang dipakai untuk conformal
  (§3.6) dan bench.
- Metrik OOF yang dilaporkan: Spearman (prediksi vs `y` aktual),
  MdAPE = median(|10^ŷ − 10^y| / 10^y) — yaitu error relatif pada rasio
  FDV/TVL, bukan pada log — dan cakupan interval.

### 3.6 Kalibrasi interval — split-conformal per kelompok ketidakpastian

- Residual OOF: `e_i = y_i − ŷ_final,OOF,i`.
- Kelompok ketidakpastian `g` (pilih berdasarkan yang tersedia):
  `g1` = tercile `log_tvl` (kecil/sedang/besar) × `g2` = ukuran sampel
  kategori (`n_cat < 5`, `5–14`, `≥15`). Gabungan maksimal 9 sel; sel dengan
  `n < 10` digabung ke sel global (fallback).
- Per sel `g`: `q15_g = persentil 15 (e_i)`, `q85_g = persentil 85 (e_i)`
  (interpolasi linear, metode `lower`/`higher` harus konsisten — pakai
  definisi persentil yang sama dengan §3.4).
- Interval prediksi tiap protokol: `[ŷ + q15_g ; ŷ + q85_g]`, lalu
  `P15 = 10^(ŷ+q15) × TVL`, `P50 = 10^ŷ × TVL`, `P85 = 10^(ŷ+q85) × TVL`.
- **Target kalibrasi: cakupan OOF P15–P85 = 0,68–0,72.** Bila cakupan OOF
  di luar rentang, sesuaikan dengan mengalikan lebar interval dengan faktor
  skala `s` (grid `s ∈ {0,85; 0,9; 0,95; 1,0; 1,05; 1,1; 1,2}` dipilih
  atas OOF, lalu **bekukan** `s` — jangan tune di test/pre-token).
- Tampilkan di dashboard: cakupan OOF aktual (mis. "0,70"), `s`, dan
  jumlah baris per sel — juri membaca ini untuk kriteria #2.

### 3.7 Launch Probability Score (LPS) & Expected Airdrop Pool Value

**LPS 0–100 (bukan probabilitas kalibrasi — label UI: "Launch Readiness
Score /100", jangan tulis "probabilitas 73%" seolah terkalibrasi):**

| Komponen | Bobot | Aturan |
|---|---|---|
| Tanpa token tercatat | 40 | 40 jika pre-token aturan baru (`symbol==null && mcap==null && gecko==null`), 0 jika launched (punya symbol ATAU gecko_id, walau mcap null) |
| Umur protokol | 20 | `20 × min(1, age_days / 1095)` (penuh di ≥3 tahun); `listed_at` null → 10 |
| Momentum TVL | 15 | `15 × clamp((chg7_w + 20) / 40, 0, 1)` (chg +20% → penuh, −20% → 0) |
| Skala TVL | 15 | `15 × clamp((log10(TVL) − 7) / 2, 0, 1)` (TVL $10 jt → 0, $1 M → penuh) |
| Kategori | 10 | 10 untuk kategori yang historis meluncurkan token di training (Dexs, Lending, Yield, Liquid Staking, Derivatives, RWA, Restaking, Perps); 5 untuk kategori lain; 0 untuk Bridge/Canonical Bridge/CEX (kecil kemungkinan token baru) |

**Expected Airdrop Pool Value:**

```
pool_rate = 0,05 + 0,05 × (LPS / 100)        → 5% (LPS 0) s.d. 10% (LPS 100)
airdrop_pool_usd = pool_rate × implied_fdv_p50
net_farm_ev_usd(tier) = (airdrop_pool_usd × expected_share_tier) − total_cost_tier
expected_share_tier = clamp(capital_tier / (TVL × 0,02), 0,0001, 0,05)
  # asumsi: farming menangkap pro-rata atas ~2% TVL yang "aktif farming",
  # dibatasi 0,01%–5% dari pool; asumsi ini WAJIB ditulis di UI sebagai footnote
```

`capital_tier` ∈ {$1.000, $10.000, $50.000} (§7). `total_cost_tier` dari §5.

### 3.8 Tabel ablasi (wajib ada di `docs/bench.md` DAN diringkas di dashboard)

| Model | Spearman OOF | MdAPE OOF | R² OOF | Cakupan P15–P85 |
|---|---|---|---|---|
| OLS (baseline Aragon) | — (R² 0,1229) | 0,894 | 0,1229 | — |
| **Linear logTVL-only OLS (final, ronde 2)** | **0,310** | **0,857** | **0,106** | **0,695** |
| OLS fitur-lengkap (12 parameter) | 0,244 | 0,864 | 0,006 | 0,711 |
| Hierarchical shrinkage + k-NN residual (ronde 1) | 0,218 | 0,904 | −0,017 | 0,695 |
| Hierarchical shrinkage saja | −0,247 | 0,883 | −0,074 | 0,695 |

Bila target tidak tercapai, implementasi **tidak boleh** mengarang angka:
tulis angka OOF sebenarnya, dan catat di bench apa yang sudah dicoba.
Angka palsu = juri membaca dossier dan menolak. **Catatan jujur ronde 2:**
model final MASIH GAGAL target Aragon (Spearman 0,310 < 0,45; MdAPE 0,857
> 0,70); hanya cakupan yang lolos.

---

## 4. Board (`board.json`)

### 4.1 Komposisi — 300 baris (final)

| Segmen | Jumlah | Aturan pilih (deterministik) |
|---|---|---|
| A. Watchlist | 40 | **Semua 40 slug watchlist, tanpa kecuali**, walau fitur anomali (40/40 tetap pre-token di bawah aturan baru — terverifikasi) |
| B. Pre-token lain | 200 | Pre-token aturan baru (TIDAK punya symbol DAN TIDAK punya mcap DAN TIDAK punya gecko_id) di luar watchlist, urut `tvl_usd` DESC, tie-break `slug` ASC, ambil 200 teratas. **Dampak ronde 2: 121/200 baris segmen B ronde 1 diganti** (terdepak: `binance-cex`, `layerzero-v2`, `aave-v3`, `morpho-blue`, `hyperliquid-bridge`); batas bawah TVL segmen B $62,87 jt → $14,90 jt |
| C. Launched pembanding | 60 | Launched (punya symbol ATAU gecko_id, walau mcap null), urut `tvl_usd` DESC, tie-break `slug` ASC, ambil 60 teratas |
| **Total** | **300** | 40 + 200 + 60 |

**Kunci top-level `board.json` (final, extra keys diizinkan gate):**

```json
{
  "as_of": "2026-11-14",
  "model": "linear logTVL-only OLS, split-conformal P15-P85",
  "ols_intercept": "<angka hasil fit>",
  "ols_slope": "<angka hasil fit>",
  "conformal_scale_s": "<angka hasil kalibrasi>",
  "oos": {"spearman": "<riil>", "mdape": "<riil>", "coverage_p15_p85": "<riil>"},
  "rows": [ { "slug", "name", "rank", "implied_value_usd", "farm_steps", "...kolom §4.2..." } ]
}
```

Nilai `oos`, `ols_intercept`/`ols_slope`/`conformal_scale_s` diisi dari hasil
komputasi build (jangan hardcode target §3.6 sebagai hasil).

### 4.2 Ranking — DUA LAPIS (kriteria juri #2: pisahkan yang tokennya sudah trading)

- **Lapis 1 — rank 1..240: pre-token (A+B)** diurutkan `implied_value_usd`
  (P50) DESC, tie-break `slug` ASC.
- **Lapis 2 — rank 241..300: launched (C)** diurutkan `implied_value_usd`
  DESC, tie-break `slug` ASC — **di bawah semua pre-token apa pun nilainya**.
- Kolom tambahan tiap baris (extra keys diizinkan gate):
  `token_status`: `"pre-token"` | `"token-listed"`;
  `is_watchlist`: boolean; `implied_p15_usd`, `implied_p85_usd`,
  `launch_score` (LPS 0–100), `airdrop_pool_usd`, `net_farm_ev_usd`
  (pada tier default $10.000), `capital_efficiency` (net EV / total cost,
  dibulatkan 2 desimal), `category`, `chains`, `tvl_usd`, `change_7d`,
  `age_days`, `multiple_p50` (= 10^ŷ_final).
- Untuk baris launched tampilkan juga `mcap_usd` aktual bila ada + label UI
  **"TOKEN SUDAH TERCATAT — pembanding, bukan target launch"** dan
  `implied_value_usd`-nya adalah prediksi model (bukan mcap aktual), supaya
  definisi kolom konsisten di seluruh board.

### 4.3 Cara hitung `implied_value_usd` + jaga monotonik & tidak semua sama

```
implied_raw = 10^ŷ_final × tvl_usd
implied_value_usd = round(implied_raw)          # dolar bulat, Math.round
```

1. Hitung untuk 300 baris.
2. Urutkan per lapis (§4.2), tie-break `slug` ASC pada setiap `sort`.
3. **Cap antar-lapis:** `cap = implied_value_usd` baris rank 240;
   tiap baris launched: `implied = min(implied, cap)`.
4. **Monotonik dalam lapis:** jalan dari rank teratas ke bawah;
   bila `implied[i] > implied[i-1]`, set `implied[i] = implied[i-1]`.
5. **Deduplikasi deterministik (anti "semua sama" + anti duplikat
   berurutan):** bila `implied[i] == implied[i-1]` setelah langkah 4,
   set `implied[i] = implied[i-1] − 1` (turun $1). Ulangi mundur bila perlu.
   Dijamin `implied ≥ 1` karena nilai terkecil board (TVL ≥ $5 jt ×
   multiple ≥ 10^−4,099) masih ≫ $1; assertion: `implied_value_usd ≥ 1`
   untuk semua baris. Pengurangan $1 tidak mengubah urutan ekonomi
   (beda relatif < 0,001%).
6. **Assertion akhir sebelum tulis file:** ranks = 1..300 tepat sekali;
   `implied` non-naik terhadap rank; tidak semua sama (periksa
   `max != min`); 40/40 watchlist hadir; tiap `farm_steps` lolos §5.5.
   Gagal satu assertion → build gagal (exit non-zero), jangan tulis
   `board.json` setengah jadi.

### 4.4 Field `name`

`name` = `name` snapshot apa adanya (jangan normalisasi kapitalisasi).
Bila `name` kosong/null (tidak ada di snapshot ini, tapi defensif):
fallback `slug`.

---

## 5. Farm plan — Chain- & Category-Aware Action Graph

### 5.1 Tabel biaya deterministik per rantai (USD — konstanta di `lib/cost-table.ts`, NAMA MODUL BARU)

| Rantai | Approve | Deposit / swap / loop (sekali) | Bridge (sekali) | Tx dasar | Rent / storage | Slippage default |
|---|---|---|---|---|---|---|
| Ethereum | $1,80 | $6,50–$14,00 (pakai **$10,25** titik tengah untuk estimasi; tampilkan range di teks langkah) | $8,00 | — | — | 5 bps |
| Arbitrum | $0,02 | $0,08–$0,25 (titik tengah **$0,17**) | $0,50 | — | — | 3 bps |
| Optimism | $0,02 | $0,08–$0,25 (**$0,17**) | $0,50 | — | — | 3 bps |
| Base | $0,02 | $0,08–$0,25 (**$0,17**) | $0,50 | — | — | 3 bps |
| Solana | — | $0,005–$0,03 (**$0,02**) | $0,30 | $0,005 | $0,20/akun | 2 bps |
| Sui | — | $0,005–$0,03 (**$0,02**) | $0,30 | $0,005 | $0,20/objek | 2 bps |
| Aptos | — | $0,005–$0,03 (**$0,02**) | $0,30 | $0,005 | $0,20/akun | 2 bps |
| BNB Chain | $0,05 | $0,15–$0,60 (**$0,38**) | $1,00 | — | — | 4 bps |
| Polygon | $0,02 | $0,05–$0,20 (**$0,13**) | $0,50 | — | — | 3 bps |
| Avalanche | $0,05 | $0,20–$0,80 (**$0,50**) | $1,00 | — | — | 4 bps |
| Rantai lain (tidak di tabel) | $0,05 | **$0,50** flat | $1,00 | — | — | 5 bps |

- **Rantai protokol** = `chains[0]` (rantai pertama tercatat) sebagai rantai
  utama; bila protokol multichain, langkah bridge memakai rantai termurah
  kedua dari daftar `chains` yang ada di tabel di atas.
- **Status angka bridge non-Ethereum:** Aragon hanya menetapkan bridge
  Ethereum ~$8,00. Angka bridge $0,50 (L2/Polygon) / $0,30 (Solana/Sui/Aptos)
  / $1,00 (BNB/Avalanche/lainnya) adalah **estimasi asumsi implementasi**
  (biaya bridge antar-L2 jauh di bawah Ethereum) — tulis sebagai asumsi di
  `docs/bench.md` dan di footnote dashboard, jangan disajikan sebagai harga
  pasar terverifikasi. Bila implementasi menemukan sumber harga yang lebih
  baik, ganti angka + catat sumbernya; jangan mengubahnya diam-diam.
- **Biaya borrow/lockup:** borrow APR = 4,5%/tahun untuk stablecoin,
  7,0% untuk aset volatil (tampilkan sebagai `$` per 60 hari di langkah
  audit: `borrow_cost = pokok_pinjam × APR × 60/365`); opportunity cost
  lockup = 3,0%/tahun atas modal terkunci (tampilkan terpisah, jangan
  dicampur ke gas).
- **Durasi default farm:** 60 hari (tulis di tiap plan). Bila kategori
  mensyaratkan lain (mis. PT-YT 30/90 hari), tulis durasi itu di langkah 1.

### 5.2 Playbook per kategori — 10 playbook (pilih by `category`, fallback §5.3)

| # | Kategori | Playbook (mekanisme riil, bukan slogan) |
|---|---|---|
| P1 | Derivatives / Perp DEX | Deposit USDC collateral → buka posisi delta-neutral (long spot / short perp, atau long di protokol ini + short di CEX) → sediakan likuiditas di LP vault ala HLP/LLP N hari → rotasi volume mingguan, tutup saat funding-rate negatif 3 hari berturut-turut |
| P2 | Liquid Staking / Restaking | Mint aset dasar → split PT/YT (Principal/Yield Token) atau LP di AMM terkonsentrasi → loop eksposur poin via lending market, Health Factor ≥ 1,35 |
| P3 | Lending / CDP | Deposit collateral utama → pinjam stable di LTV 65% → re-supply (folding leverage 2,5×) → jaga HF ≥ 1,35, deleverage bila HF < 1,5 |
| P4 | Bridge / Canonical Bridge | Routing likuiditas antar rantai murah (Base ↔ Arbitrum ↔ Optimism) di jam gas rendah → single-sided LP di bridge pool → klaim fee + poin per volume |
| P5 | Dexs (AMM) | Sediakan LP concentrated-range ±15% dari harga kini → rebalance tiap 7 hari / bila keluar range → kumpulkan fee + insentif |
| P6 | Yield / Yield Aggregator | Deposit ke vault agregator → auto-compound → pindah vault bila APY turun >30% selama 7 hari |
| P7 | RWA | Deposit stable → beli/mint token RWA (T-Bill/kredit) → hold s.d. jatuh tempo / jual di secondary bila premium >2% |
| P8 | Basis Trading | Long spot + short perp seimbang (cash-and-carry) → panen funding positif → tutup bila funding < 0 selama 5 hari |
| P9 | Risk Curators / Onchain Capital Allocator | Alokasi ke vault kurator → diversifikasi 3 vault (bobot 50/30/20) → review kurator tiap 14 hari |
| P10 | Stablecoin / Payments / lainnya | Deposit stable ke pool/tabungan → gunakan untuk pembayaran/volume rutin → tarik berkala tiap 30 hari |

Tiap playbook diekspansi menjadi **6–8 langkah** (3 minimum gate, 12 maksimum;
target 7 langkah: 1 persiapan + 4 eksekusi + 1 monitoring + 1 audit akhir).
Langkah 1 selalu: persiapan modal + rantai + dompet + cek token tercatat.
Langkah terakhir **SELALU** audit biaya & EV (§5.4).

### 5.3 Fallback kategori

- `category == null` atau tidak ada di P1–P10 → pakai playbook generik
  "Deposit + Hold + Monitor": deposit → hold 60 hari → cek mingguan →
  audit. Tetap dengan biaya rantai yang benar (§5.1), jangan teks kosong.
- Protokol launched (lapis 2): playbook sama, tapi langkah 1 wajib memuat
  kalimat *"Token sudah tercatat — plan ini untuk pembanding / yield, bukan
  farming airdrop"* dan LPS-nya 0 pada komponen tanpa-token (§3.7).

### 5.4 Format tiap langkah + langkah audit terakhir

Format baku (wajib ada di tiap langkah, kecuali langkah 1 yang boleh tanpa
biaya bila murni persiapan — tetap beri `Biaya: $0,00`):

```
[Fase X | Rantai: <nama> | Biaya: $<gas> gas + $<slippage> slippage] <kalimat aksi konkret: apa, berapa, di mana, berapa lama>
```

Contoh (Arbitrum, P1, tier $10.000 — panjang harus 20–600 karakter):

> `[Fase 2 | Rantai: Arbitrum | Biaya: $0.17 gas + $3.00 slippage (3 bps)] Alokasikan $10,000 USDC ke brankas likuiditas utama dan buka posisi delta-neutral 2x ($20,000 notional) untuk mengakumulasi volume mingguan tanpa eksposur harga arah.`

**Langkah terakhir (audit) — template baku:**

```
[Fase Audit | Rantai: <utama> | Biaya: $TOTAL] Total biaya 60 hari: $<gas+fee> gas/fee + $<slippage> slippage + $<borrow> borrow + $<lockup> lockup = $<TOTAL>. Estimasi alokasi: $<POOL> pool × <SHARE>% share = $<EV_GROSS>. Net EV: $<NET> (tier $<TIER>). Risk/reward P15/P50/P85: $<P15_EV> / $<P50_EV> / $<P85_EV>. Bila Net EV < 0, jangan eksekusi.
```

Angka di audit dihitung dari §3.7 + §5.1 pada tier default $10.000
(untuk `board.json`); dashboard menghitung ulang per tier (§7).

### 5.5 Clamp & assertion farm steps (WAJIB sebelum tulis `board.json`)

```text
untuk tiap baris, tiap langkah s:
  s = s.trim()
  bila len(s) < 20:  tambah detail biaya/durasi dari tabel §5.1 sampai ≥ 20
  bila len(s) > 600: potong di batas kalimat terakhir sebelum karakter 600,
                     lalu tambah "…" — TAPI potongan tidak boleh membuang
                     tag [Fase … | Biaya: …]; bila tag ikut terpotong,
                     bangun ulang langkah dari template pendek
  assert 20 ≤ len(s) ≤ 600, 3 ≤ len(steps) ≤ 12
  assert tiap langkah mengandung "Biaya: $" (kecuali langkah 1 persiapan
          yang mengandung "Biaya: $0.00")
gagal assertion → build gagal (exit non-zero)
```

Peringatan Aragon: interpolasi nama rantai panjang / desimal tak dibulatkan
adalah penyebab klasik langkah > 600 karakter. Semua dolar dibulatkan
**2 desimal**, semua persen **1 desimal**, nama rantai dipendekkan
(`Ethereum` → `Ethereum`, `BNB Chain` tetap — jangan pakai nama panjang lain).

---

## 6. Arsitektur program (`main.ts` + `lib/`)

### 6.1 Struktur repo yang diusulkan (final)

```
token-radar-account2/                  # repo GitHub baru, dibuat SETELAH 14 Nov 2026
├── main.ts                            # entrypoint, Node 22 stdlib-only
├── lib/
│   ├── snapshot-loader.ts             # baca + validasi snapshot.json (10 field/protokol)
│   ├── valuation-engine.ts            # OLS linear logTVL-only (§3.2)
│   ├── conformal-calibrator.ts        # residual OOF + kuantil per sel + faktor skala s (§3.6)
│   ├── launch-scorer.ts               # LPS + airdrop pool + Net Farm EV (§3.7)
│   ├── cost-table.ts                  # tabel biaya §5.1 + borrow/lockup
│   ├── farm-planner.ts                # 10 playbook §5.2 + format + clamp §5.5
│   ├── board-assembler.ts             # komposisi 300 baris + ranking 2 lapis + cap/dedup §4
│   └── bench-reporter.ts              # 5-fold CV OOF + metrik + tulis docs/bench.md (angka riil)
├── vendor/
│   └── makefun-board.ts               # DICOPY APA ADANYA via `cp` dari kit starter, TANPA DIBACA
├── dashboard/
│   ├── index.html                     # ≤14 KiB target
│   ├── style.css                      # ≤12 KiB target (palet §7.5 — PILIHAN SENDIRI)
│   ├── app.js                         # ≤16 KiB target (render + sort/filter + tier toggle)
│   └── data.js                        # ≤18 KiB target (kolom render saja, lihat §2)
├── screenshots/
│   ├── 01-master-detail.png           # 1440×900, §8.1
│   ├── 02-model-analytics.png         # 1440×900, §8.2
│   └── 03-filter-farm-matrix.png      # 1440×900, §8.3
├── docs/
│   ├── spec.md                        # dokumen ini
│   └── bench.md                       # hasil bench OOF riil (ditulis bench-reporter.ts)
├── LICENSE                            # MIT
└── .makefun/
    └── owner.json                     # {"wallet": "6KDj7fJrxgpM37sQSAspovixiPVdj71k4kKgWwnvpBPL"}
```

**Nama modul/fungsi BARU** (jangan pakai nama starter — starter tidak dibaca,
jadi nama di atas dipilih dari nol): `valuation-engine.ts`,
`conformal-calibrator.ts`, `launch-scorer.ts`, `farm-planner.ts`,
`board-assembler.ts`, `bench-reporter.ts`, `snapshot-loader.ts`,
`cost-table.ts`. Fungsi kunci (nama final):
`fitLinearLogTvl()`, `predictLinear()`, `chgWinsorBounds()`,
`calibrateConformalBand()`, `scoreLaunchReadiness()`, `priceFarmPlan()`,
`assembleBoardRows()`, `enforceMonotoneValues()`, `clampFarmStep()`.

### 6.2 Alur `main.ts` (urutan final)

```
1. mkdir -p /output (JANGAN hapus direktori /output itu sendiri — hapus
   isinya file-per-file bila perlu; grader me-mount direktori itu)
2. baca /input/snapshot.json (path dari argv --input, default sesuai RULES)
   → snapshot-loader.ts validasi: 758 protokol, 40 watchlist, 10 field
3. valuation-engine.ts: training 128 → OLS logTVL-only
4. bench-reporter.ts: 5-fold OOF → Spearman / MdAPE / coverage → tulis
   docs/bench.md (angka riil) + stdout ringkas
5. conformal-calibrator.ts: kuantil per sel + faktor s → P15/P50/P85
6. launch-scorer.ts + cost-table.ts + farm-planner.ts: LPS, pool, plan/row
7. board-assembler.ts: 300 baris, ranking 2 lapis, cap/dedup, assertion §4.3.6
8. tulis /output/board.json (JSON.stringify 2-spasi? TIDAK — 0 spasi/compact
   untuk hemat byte; ≤8 MiB), /output/dashboard/data.js
9. cp -r dashboard/ screenshots/ → /output/ (dashboard tanpa data.js lama)
10. buildDossier('/output', {text_max_bytes: 65536}) via vendor/makefun-board.ts
    → /output/dossier.json; assert ≤1,5 MiB
11. stdout: ringkasan (N baris, watchlist 40/40, Spearman, MdAPE, coverage,
    byte board/dashboard/dossier, sha256 tiap output)
```

### 6.3 Larangan determinisme (§9 detail ada di bawah)

- Tidak ada `Math.random()`, `Date.now()`, `new Date()` di jalur hitung.
  Tanggal acuan SATU-SATUNYA: `as_of` snapshot (`2026-11-14`) — umur dihitung
  dari tanggal itu, bukan tanggal run.
- PRNG bila perlu: Mulberry32(seed 20261114).
- Semua `sort` memakai tie-breaker leksikografis (`slug`).
- Jangan iterasi `Object.keys`/`Map` tanpa sort dulu bila urutan memengaruhi output.

---

## 7. Dashboard (master-detail, SUDAH terbuka di t=0)

### 7.1 Prinsip t=0 (prioritas Aragon #2)

Saat halaman pertama kali dimuat, **tanpa klik apa pun**, layar sudah
menampilkan: KPI strip + tabel kiri + panel detail protokol **rank #1 pre-token**
sudah terpilih dan terbuka penuh (waterfall, kartu cost-vs-return, alur farm).
Halaman yang di t=0 hanya tabel kosong = kalah di pairwise judging.

### 7.2 Layout (desktop 1440×900 — viewport screenshot)

```
┌──────────────────────────────────────────────────────────────────┐
│ Header: "TOKEN LAUNCH RADAR — akun 2" + as_of 2026-11-14 +        │
│         "FDV ≈ mcap tercatat · 758 protokol · snapshot DefiLlama"│
├──────────────────────────────────────────────────────────────────┤
│ KPI STRIP (5 kartu): Total Unlaunched TVL | Watchlist 40/40 |     │
│   OOS Spearman | Conformal Coverage P15–P85 | Median Implied FDV │
├──────────────────────────────────────────────────────────────────┤
│ Filter bar: [search slug/nama] [kategori ▾] [rantai ▾]            │
│   [status: Semua / Pre-token / Token tercatat ▾] [min Net EV $ ▾]│
│   [sort: Risk-Adjusted EV ▾]  Capital Tier: ($1k|$10k|$50k)      │
├──────────────────────────────┬───────────────────────────────────┤
│ TABEL KIRI 60%               │ PANEL KANAN 40% (detail #1)       │
│ sticky header, baris klik    │ • Nama + badge + pill rantai      │
│ • rank, nama, kategori badge │ • Waterfall dekomposisi valuasi   │
│ • sparkline/range P15–P50–P85│ • Kartu cost vs return (per tier) │
│ • pill rantai, Net Farm EV,  │ • Alur farm steps + biaya/langkah │
│   Capital Efficiency Score   │ • Rumus model linear (a, b, ŷ)    │
│ • badge "TOKEN SUDAH         │ • Tombol "Lihat di board.json"    │
│   TERCATAT" (baris launched, │   (teks, bukan link http)         │
│   abu-abu, di bawah)         │                                   │
└──────────────────────────────┴───────────────────────────────────┘
│ Footer: metodologi singkat + asumsi (FDV≈mcap, share 2% TVL      │
│   aktif, pool 5–10%) + "Bukan saran investasi"                    │
└──────────────────────────────────────────────────────────────────┘
```

### 7.3 Komponen & kolom (definisi final)

- **KPI strip (5 kartu, angka riil dari build — jangan hardcode):**
  1. Total Unlaunched TVL = $135,80 Miliar (jumlah TVL 342 pre-token);
  2. Watchlist 40/40; 3. OOS Spearman (angka bench §3.6, mis. target >0,45);
  4. Conformal Coverage (angka OOF, target 0,68–0,72);
  5. Median Implied FDV (median P50 atas 240 pre-token).
- **Tabel kiri:** kolom `Rank | Protokol (nama + slug kecil) | Kategori
  (badge) | Rantai (pill, maks 3 + "+n") | Implied FDV P50 (dengan range
  bar P15–P50–P85 di bawah angka) | Net Farm EV (tier aktif) |
  Cap. Efficiency (Net EV / total cost, 2 desimal) | LPS`.
  Sort default: **Risk-Adjusted EV** =
  `Net Farm EV / max((P85−P15)/P50, 0,05)`
  (EV dibagi lebar interval relatif — makin pasti, makin tinggi;
  floor 0,05 mencegah pembagian dengan interval yang sangat sempit
  menghasilkan skor tak berhingga; bila Net EV negatif, skor tetap
  negatif sehingga baris merugikan jatuh ke bawah).
  Baris launched: latar abu-abu + badge; tetap bisa diklik untuk detail.
- **Panel kanan — waterfall dekomposisi valuasi (SVG inline, tanpa lib):**
  dua batang: `Intercept (a)` → `+ efek logTVL (b·logTVL)` → `= ŷ_final`
  → `× TVL = Implied FDV P50`, dengan P15/P85 sebagai whisker.
  Dekomposisi yang jujur untuk model linear — tidak ada efek kategori/
  rantai/residual k-NN (model tidak memakai fitur-fitur itu).
  Angka waterfall dalam log10 (2 desimal) + dolar di ujung.
- **Kartu cost vs return (per tier aktif):** Total Cost (gas+fee+slippage+
  borrow+lockup), Estimasi Alokasi (pool × share), Net EV, Risk/Reward
  (P50 EV / Total Cost). Berubah saat tier diganti.
- **Capital Tier Toggle $1k / $10k / $50k:** tombol radio di filter bar.
  Menghitung ulang **client-side di `app.js`** (tanpa reload, tanpa network):
  `total_cost` dihitung ulang dari `cost-table` yang di-inline ringkas ke
  `data.js` (biaya per rantai + slippage bps + borrow APR);
  `expected_share = clamp(tier / (TVL×0,02), 0,0001, 0,05)`;
  Net EV & Cap. Efficiency di tabel + panel kanan ikut berubah.
  Tier default: **$10.000** (sama dengan `board.json`).
- **Sort/filter (wajib berfungsi, dibuktikan screenshot 3):**
  sort: Risk-Adjusted EV (default), Implied FDV, Net Farm EV, TVL,
  LPS, Umur. Filter: kategori (dropdown dari kategori yang ada),
  rantai (dropdown), status token (Semua / Pre-token / Token tercatat),
  min Net EV ($0 / $100 / $1.000 / $10.000), search teks (slug/nama,
  case-insensitive, substring). Filter + sort + tier + pilihan baris
  disimpan di `app.js` state (bukan localStorage — hindari state
  persisten yang membingungkan screenshot).
- **Tab kedua "Model & Kalibrasi"** (untuk screenshot 2, §8.2): scatter
  SVG `log10(TVL)` (x) vs `log10(Implied FDV)` (y) untuk 240 pre-token +
  60 launched (warna beda + legenda), band P15–P85 sebagai area transparan,
  garis diagonal `FDV = TVL`, dan panel "Multiple antar kategori"
  (median `10^ŷ` per kategori, bar horizontal). Tab ini dirender dari
  `data.js` yang sama — bukan gambar eksternal.

### 7.4 Data yang dirender (`data.js` — hemat byte, §2)

`data.js` berisi SATU variabel global `window.RADAR = {...}`:
`meta` (as_of, n, watchlist 40/40, metrik bench, a, b, s, median),
`costTable` ringkas (§5.1, angka saja), `rows` (300 baris, kolom:
slug, name, category, chains (maks 3), tvl, p15, p50, p85, lps, pool,
netEv10k, totalCost10k, capEff, token_status, is_watchlist, multiple,
farm_summary {n_steps, total_cost, first_step_singkat ≤120 karakter}).
**Tidak ada** teks farm lengkap di `data.js` (itu di `board.json`).
Bila `data.js` melewati 18 KiB, potong `farm_summary.first_step` jadi
≤80 karakter dan `chains` jadi 2 — jangan potong baris.

### 7.5 Palet & tipografi — PILIHAN SENDIRI (berbeda dari starter)

> Starter tidak dibaca, jadi palet ini dipilih dari nol dan wajib dipakai
> apa adanya oleh implementasi — jangan "menyesuaikan" ke palet akun 1.

- **Konsep: "Ledger / arsip dagang"** — kertas hangat, tinta gelap, aksen
  tembaga; terasa seperti buku besar, bukan dashboard neon.
- **Palet (hex final):**
  - Kertas/latar: `#F7F2E7` (parchment), permukaan kartu: `#FFFDF6`
  - Tinta utama: `#1C2733` (slate-ink), tinta sekunder: `#5B6B7A`
  - Garis/border: `#D8CFC0` (sand-line)
  - Aksen utama: `#9A5B13` (copper/tembaga) — header, rank #1, tombol aktif
  - Aksen kedua: `#1F6F6B` (deep teal) — nilai positif / EV / P50
  - Peringatan: `#A33B2E` (brick) — Net EV negatif / risiko
  - Badge kategori: latar `#EDE4D3` + teks `#1C2733`
  - Baris launched: latar `#E9E6DE` + badge abu-abu `#6B7280`
  - Range bar P15–P85: track `#D8CFC0`, isi `#1F6F6B`, titik P50 `#9A5B13`
- **Tipografi (tanpa font eksternal — system stack saja):**
  - Judul/heading: `Georgia, 'Times New Roman', serif` (nuansa ledger)
  - Data/angka/tabel: `ui-monospace, 'SF Mono', Menlo, Consolas, monospace`
    untuk angka dolar (rata kanan, tabular), dan
    `system-ui, -apple-system, 'Segoe UI', sans-serif` untuk teks isi.
  - Ukuran: judul 20px, KPI angka 20px monospace, tabel 13px, detail 13px,
    footer 11px. Tidak ada teks < 11px.
- **Tanpa framework eksternal, tanpa font eksternal, SVG inline saja**
  (sparkline, range bar, waterfall, scatter — semua `<svg>` buatan `app.js`).
  Spacing konsisten kelipatan 4px/8px; radius 6px; bayangan tipis 1px.
- **Teks untuk juri (di halaman, bukan komentar tersembunyi):**
  di bawah KPI strip, satu baris: *"Model: OLS linear logTVL-only atas
  log10(FDV/TVL), 128 protokol bertoken; interval split-conformal P15–P85.
  Protokol launched diranking terpisah di bawah sebagai pembanding."* — ini
  menjawab kriteria juri #2 secara eksplisit di layar.

### 7.6 Aturan no-network (checklist implementasi)

- Cari `http://` dan `https://` di SEMUA file `dashboard/` (termasuk
  `data.js`): hasil harus **nol** kemunculan di atribut/import/CSS.
  Pengecualian yang diizinkan RULES hanya teks terlihat/komentar — tapi
  implementasi **dilarang memakai pengecualian itu**: nol kemunculan di
  mana pun lebih aman (jangan tulis URL DefiLlama di dashboard; tulis
  "sumber: DefiLlama (snapshot beku 2026-11-14)" sebagai teks tanpa URL).
- Tidak ada `<img src=http>`, `<link href=http>`, `@import`, `fetch(`,
  `XMLHttpRequest`, font eksternal.

---

## 8. Screenshot (3 file, komplementer — 1440×900, PNG, target 300–350 KiB/file)

| # | File | Isi (wajib terlihat) | State halaman |
|---|---|---|---|
| 1 | `01-master-detail.png` | **Master-detail t=0**: KPI strip lengkap, tabel kiri + panel kanan protokol rank #1 pre-token terbuka penuh (waterfall + cost-vs-return + farm steps), filter Watchlist aktif, sort **Risk-Adjusted EV** | Watchlist = ON, sort = Risk-Adjusted EV, baris #1 terpilih, tier $10k |
| 2 | `02-model-analytics.png` | **Tab "Model & Kalibrasi"**: scatter SVG log TVL vs log Implied FDV + band P15–P85 + garis FDV=TVL + panel perbandingan multiple antar kategori + kartu metrik (Spearman, MdAPE, coverage, k, s) + tabel ablasi singkat | Tab Model aktif |
| 3 | `03-filter-farm-matrix.png` | **Filter multi-kriteria + Farm Execution Matrix**: filter kategori Restaking/Lending + rantai L2 (Arbitrum/Base/Optimism) + biaya eksekusi < $25, hasil terfilter terlihat (jumlah hasil + baris), panel kanan menampilkan **Farm Execution Matrix** (tabel langkah × biaya × durasi untuk protokol terpilih) | Filter aktif seperti di atas, tier $10k |

**QC screenshot (wajib):** baca sendiri tiap PNG pada zoom 100% sebelum
submit — teks ≥ 11px harus terbaca, tidak ada tabel kosong, tidak ada
scrollbar yang memotong KPI, panel kanan tidak terpotong. Simpan catatan QC
di `docs/bench.md` (tanggal + hasil baca). Nama file diawali angka supaya
urutan cover = screenshot 1 (cover = screenshot pertama menurut nama).

---

## 9. Determinisme & reproduksibilitas

1. **Satu-satunya tanggal:** `as_of` = 2026-11-14 (dari snapshot).
   Umur, seed, dan label memakai tanggal itu.
2. **Seed PRNG:** Mulberry32(20261114) bila ada kebutuhan acak
   (CV split cadangan, subsampling). Default CV memakai `index % 5`
   atas urutan `slug` — tanpa PRNG sama sekali.
3. **Sort:** selalu `sort((a,b) => kunci(a)-kunci(b) || a.slug.localeCompare(b.slug))`.
4. **Iterasi:** objek/`Map` yang memengaruhi output di-`sort` key-nya dulu.
5. **Float:** pembulatan hanya di titik akhir (dolar bulat, 2 desimal untuk
   biaya, 3 desimal untuk log). Jangan `toFixed` di tengah perhitungan.
6. **Verifikasi 2-run:** jalankan `main.ts` 2× ke direktori output berbeda,
   bandingkan `sha256sum board.json dossier.json dashboard/data.js` —
   harus identik. Catat hash di bench.
7. **Budget waktu:** target runtime < 30 detik (batas 120 detik). OLS atas
   128 latih × 300 prediksi — trivial; bila lambat,
   penyebabnya pasti I/O dossier/screenshot, bukan model.

---

## 10. Checklist verifikasi 19 poin (implementasi WAJIB mencentang semua sebelum submit)

| # | Cek | Kriteria lolos |
|---|---|---|
| 1 | Gate `dashboard_files` | index.html + ≥1 css + ≥1 js; ≤400 file/4 MiB; nama file valid; nol `http(s)://` di atribut/import/CSS |
| 2 | Gate `board_file` | 300 baris, 100–4.000; ≤8 MiB; slug valid & unik; `implied_value_usd` bulat positif ≤1e14 |
| 3 | Gate `sorted_by_value` | rank 1..300 tepat sekali; implied non-naik; tidak semua sama |
| 4 | Gate `coverage` | 40/40 slug watchlist hadir (assertion build + cek manual `jq`) |
| 5 | Gate `farm_steps` | tiap baris 3–12 langkah, tiap langkah 20–600 karakter setelah trim |
| 6 | Gate `screenshots` | 3 file, tiap ≤512 KiB, PNG utuh, 1440×900 (panjang ≤1440, pendek ≥800) |
| 7 | Gate `dossier_matches` | `dossier.json` = `buildDossier('/output', {text_max_bytes: 65536})`, ≤1,5 MiB, byte-identik |
| 8 | Sumber dashboard ≤65.536 byte | `index.html+style.css+app.js+data.js` ≤ ~60 KiB (target §2) |
| 9 | Determinisme 2 run | 2 run → `sha256sum` board/dossier/data.js identik |
| 10 | Bench OOS | Spearman >0,45; MdAPE <0,70; cakupan P15–P85 0,68–0,72 (angka RIIL di `docs/bench.md`; bila gagal, tulis angka riil + upaya, jangan karang) |
| 11 | Fuzz board | script fuzz kecil: acak urutan baris input → rank/implied tetap sama; ganti 1 slug watchlist → build gagal (coverage assertion) |
| 12 | QC screenshot dibaca sendiri | 3 PNG dibaca zoom 100%: teks terbaca, t=0 penuh, tidak ada panel kosong/terpotong |
| 13 | Token terpisah | 60 baris launched rank 241–300, badge "TOKEN SUDAH TERCATAT", label pembanding di UI + board |
| 14 | Biaya farm konkret | tiap langkah mengandung `Biaya: $`; langkah audit berisi total + EV + P15/P50/P85; biaya sesuai tabel §5.1 per rantai |
| 15 | Dashboard t=0 | buka `index.html` tanpa klik: KPI + tabel + detail #1 terlihat |
| 16 | Tier toggle berfungsi | $1k/$10k/$50k mengubah Net EV & Cap. Efficiency di tabel + panel kanan (uji klik manual) |
| 17 | Sort/filter berfungsi | tiap sort + tiap filter mengubah isi tabel (uji manual, buktikan screenshot 3) |
| 18 | No-network | `grep -r "http" dashboard/` → nol (di luar teks yang diizinkan — target implementasi: nol total) |
| 19 | Transcript gate (sesi implementasi) | sesi kerja NYATA: tiap file ditulis lalu **direvisi di ≥2 pesan berbeda** untuk file yang sama; total **≥5 assistant turn berteks**; jangan tulis semua file dalam satu pesan raksasa; `main.ts` punya ≥1 authored line; total authored ≥30% counted lines |

---

## 11. Yang masih meragukan / keputusan untuk fase implementasi

1. **HHI & share rantai adalah proxy** (snapshot tidak punya `chainTvls`).
   Ronde 2: keduanya sudah tidak dipakai model linear sama sekali; hanya
   `change_7d` winsorized yang dipakai untuk komponen momentum LPS (§3.7).
2. **(Dihapus ronde 2 — bobot hierarki 0,6/0,4 tidak lagi berlaku.)**
   Model linear tidak punya bobot hierarki; bila ronde 3 mengembalikan
   model hierarkis, catat bobot + grid di bench.
3. **Koefisien OLS (a, b) dan faktor skala conformal `s`**
   semuanya dipilih via CV OOF; angka final adalah hasil komputasi,
   bukan angka di dokumen ini. Bila hasil CV jauh dari target (§3.6),
   laporkan ke parent sebelum mengubah arsitektur (jangan ganti ke GBDT).
4. **16 baris `mcap ≤ 0`** dibuang dari training — bila ternyata
   `mcap = 0` itu artefak DefiLlama untuk token yang baru listing,
   keputusan buang tetap benar (log tidak terdefinisi); jangan imputasi.
5. **Ukuran `data.js` vs 65.536 byte**: bila 300 baris tidak muat dalam
   18 KiB, prioritas potong: (a) `farm_summary.first_step`,
   (b) `chains` → 2, (c) `name` panjang dipotong tampilannya saja di UI
   (bukan di board.json). Jangan kurangi jumlah baris dashboard di bawah 300.
6. **Screenshot 2 & 3 butuh tab/filter yang berfungsi** — bila `app.js`
   belum stabil, screenshot diambil dari state yang sama persis dengan
   yang dirender `app.js` (jangan mockup HTML terpisah untuk screenshot).

---

## 12. Catatan kepatuhan (jangan dihapus)

- Entri ini akun 2 (@reni), wallet
  `6KDj7fJrxgpM37sQSAspovixiPVdj71k4kKgWwnvpBPL`.
- Jangan menyalin kode, nama fungsi, CSS, atau kalimat dossier dari akun 1.
- Semua angka bench di dokumen ini yang berlabel "target" adalah target,
  bukan hasil — hasil riil ditulis implementasi di `docs/bench.md`.
- Deadline: **14 Des 2026 17:00 WIB**. Submit via `makefun` CLI sesuai
  RULES (check → bundle transcripts → submit); kunci submit di
  `~/workspace/makefun-kit/keypair.json` (dipakai fase submit, bukan fase ini).
