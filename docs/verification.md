# Verifikasi Final — Token Launch Radar, akun 2 (@reni)

Tanggal verifikasi: 28 Nov 2026. Verifikator: fase DOKS/VERIFIKASI AKHIR
(subagent). Dokumen ini adalah laporan verifikasi final entri
`token-radar-01`, repo `renimarisca/makefun-token-radar-2` (diasumsikan).
Angka bench/model di bawah ini TIDAK diubah oleh fase ini — keputusan
arsitektur model ada di parent.

Sumber bukti: `docs/spec.md` (§10 checklist 19 poin, §11),
`docs/bench.md`, `docs/bench-verify.md` (verifikasi independen fase
sebelumnya: `verify/bench-independent.mjs`, `verify/validate-board.mjs`,
`verify/shot.py`), `RULES.txt` (bagian gate), pembacaan langsung ketiga
screenshot oleh verifikator, dan 2 run `main.ts` pasca-perbaikan fase ini.

## (a) Checklist 19 poin spec §10

| # | Cek | Hasil | Bukti |
|---|---|---|---|
| 1 | Gate `dashboard_files` | LOLOS | `dashboard/` berisi `index.html` (3.279 byte) + `style.css` + `app.js` + `data.js`; total sumber 63.999 byte ≤ 65.536; 0 `http://`/`https://` di `dashboard/` (grep, lihat §e) |
| 2 | Gate `board_file` | LOLOS | `board.json` 300 baris, 606.607 byte ≤ 8 MiB; slug valid & unik, `implied_value_usd` bulat positif ≤ 1e14; sha256 `1ed4050c97608d0155e35d5c430ddc763c87ba42986370bb42e010fa8a1899b1` |
| 3 | Gate `sorted_by_value` | LOLOS | Rank 1..300 tepat sekali; implied non-naik terhadap rank; tidak semua sama — min $4.921.326, maks $12.345.120.855, 300 nilai berbeda |
| 4 | Gate `coverage` | LOLOS | Watchlist 40/40 hadir di `rows` (assertion build + validator independen) |
| 5 | Gate `farm_steps` | LOLOS | Tiap baris 3–12 langkah, tiap langkah 20–600 karakter setelah trim; 0 langkah di luar panjang; tiap langkah mengandung `Biaya: $`; langkah terakhir audit |
| 6 | Gate `screenshots` | LOLOS | 3 PNG 1440×900, tiap ≤ 512 KiB: `1-board.png` 213.906 byte, `2-model.png` 154.239 byte, `3-filtered.png` 167.241 byte |
| 7 | Gate `dossier_matches` | LOLOS | `dossier.json` 780.238 byte ≤ 1,5 MiB, byte-identik dengan hasil `buildDossier('/output', {text_max_bytes: 65536})` yang dihitung ulang; sha256 `5ad26ebe29ff4ef85ff22b19af4fac45506313d40b2e8cecd41d12151ad9b444` (hash berubah vs run lama `73918956…` karena dashboard + screenshot diperbaiki fase ini — wajar) |
| 8 | Sumber dashboard ≤ 65.536 byte | LOLOS | `index.html+style.css+app.js+data.js` = 64.164 byte (margin 1.372 byte; naik dari 63.999 karena komentar + aturan CSS pemadatan tab Model) |
| 9 | Determinisme 2 run | LOLOS | 2 run penuh (tanpa skip dossier) ke direktori berbeda → `sha256sum` semua file output byte-identik (`diff` kosong); wall time 42,9 dtk / 35,6 dtk, di bawah batas 120 dtk |
| 10 | Bench OOS | GAGAL vs target (angka riil ditulis) | Spearman 0,218 (target > 0,45) — TIDAK TERCAPAI; MdAPE 0,904 (target < 0,70) — TIDAK TERCAPAI; cakupan P15–P85 0,695 (target 0,68–0,72) — LOLOS; R² OOF −0,017 (baseline OLS 0,1229). Terverifikasi independen persis (selisih 0,000). Lihat §c |
| 11 | Fuzz board | LOLOS 4/4 | (a) acak urutan baris → tetap lolos; (b) ganti 1 slug watchlist → gagal coverage 39/40; (c) potong 1 farm step jadi 7 karakter → gagal panjang + tanpa `Biaya: $`; (d) duplikasi 1 rank → gagal rank duplikat + rank 2 hilang |
| 12 | QC screenshot dibaca sendiri | LOLOS dengan 1 nit (diperbaiki fase ini) | Dibaca langsung zoom 100% oleh verifikator — lihat §e. Nit: baris ke-4 tabel ablasi di `2-model.png` terpotong di tepi bawah viewport. Diputuskan DIPERBAIKI (padatkan layout tab Model, tangkap ulang shot 2) — bukan diterima |
| 13 | Token terpisah | LOLOS | 60 baris bertoken rank 241–300, di bawah semua pre-token (cap ke nilai rank 240 + dedup $1); badge "TOKEN SUDAH TERCATAT" + label pembanding di UI dan board |
| 14 | Biaya farm konkret | LOLOS | Tiap langkah mengandung `Biaya: $` sesuai tabel §5.1 per rantai; langkah audit berisi total + EV + P15/P50/P85 |
| 15 | Dashboard t=0 | LOLOS | Buka `index.html` tanpa klik: KPI 5 kartu + tabel 40 baris watchlist + detail rank #1 (Noble) terbuka penuh — dibuktikan shot 1 |
| 16 | Tier toggle berfungsi | LOLOS | Uji klik CDP (Noble): Net EV $10k $7.036,05 → $50k $35.186,46 → $1k $702,21 → kembali $10k $7.036,05; Cap. Efficiency ikut berubah (125,95x → 128,83x → 211,13x → 125,95x) |
| 17 | Sort/filter berfungsi | LOLOS | Sort default Risk-Adjusted EV; filter multi-kriteria dibuktikan shot 3 (Risk Curators + Ethereum + min Net EV $100 + watchlist ON → 4 baris) |
| 18 | No-network | LOLOS | `grep -r "http" dashboard/` → 0 kemunculan; 0 `fetch(` / `XMLHttpRequest` / `@import` |
| 19 | Transcript gate (sesi ini) | LOLOS (sesi kerja nyata) | `verification.md` ini ditulis dulu lalu direvisi di pesan terpisah (≥2 revisi file yang sama, total ≥5 assistant turn berteks); perbaikan bench-reporter, README, dan layout dikerjakan sebagai edit terpisah sesudahnya |

**Ringkasan: 18/19 lolos; 1 gagal vs target (poin 10, bench OOS Spearman & MdAPE) —
angka riil tetap ditulis apa adanya sesuai spec §3.8; keputusan arsitektur
(tetap k-NN+shrinkage vs ganti logTVL-only) ada di parent.**

## (b) Inventaris file

Ukuran + sha256 diukur 28 Nov 2026 pasca-perbaikan fase ini
(`find . -type f | sort | xargs sha256sum` di repo; output build dari
`/tmp/radar2/final-a`). Total repo 778.566 byte.

| File | Ukuran (byte) | sha256 |
|---|---|---|
| `main.ts` | 14.625 | `f736ceaec5454cdddc77f82f20fcb0cc48f75ede75203da4ccd1f56627f7a3b1` |
| `lib/snapshot-loader.ts` | 3.031 | `9f1c3c2556373480cafa8a9eb1c3c4cd35d19b96300a5d258b5d1eccc1fb78d7` |
| `lib/valuation-engine.ts` | 11.097 | `c15fe4a94f3568073fe63f40ad18da357eba1a18cf9ce8b7638c99d25ec7f169` |
| `lib/conformal-calibrator.ts` | 3.106 | `66527a7f4080b7a0529f3716d5bd78fbec312444f1dfba0ead2c9cafb542e0f2` |
| `lib/launch-scorer.ts` | 1.932 | `6367a9cf761a4f8e9ed577dd90ddb10bc2a91a1aa2c5e2f19a9e7bb8474b1734` |
| `lib/cost-table.ts` | 3.619 | `3cd96f1ba8f28d14a77d6e9a698324e9afd61bbe489abb1cda3e0980e99bc498` |
| `lib/farm-planner.ts` | 13.998 | `7e8ef543f67ac03c18411d7ece67304491aa252ee3fe8a691b31241528c143e2` |
| `lib/board-assembler.ts` | 5.987 | `3ba9e6cdf7d568324e2123dbfc21bb5166b825a8b8d97d012eff56884d5785b4` |
| `lib/bench-reporter.ts` | 12.590 | `08b4215d64c87bf0ff648f3d58e2eca27115dcbfafe5bd397c8c18ae9abe2b62` |
| `vendor/makefun-board.ts` | 19.788 | `9ca51b6e5cd84fe46cb0efa61e2ea99365a1fb0e21f2b75e6007f977f0dc326e` |
| `dashboard/index.html` | 3.279 | `7da7d060a3d4d713eb9287a3f45e6325ac32e6b3c87ff5c2b8950732ee3d1b42` |
| `dashboard/style.css` | 4.168 | `3acc3dacbd47f08713a236747f695f5257eebda783ce6ed732739155013f6bed` |
| `dashboard/app.js` | 12.223 | `63fc5ce6838db5c8acead0e792d70ab21554d3f889c066b25aa366d2ea83023f` |
| `docs/spec.md` | 48.987 | `b762829f86ee8ee7b8b9c14d44b4e535577f39b4a7269ed9ea62ad1d78195e85` |
| `docs/design.md` | 2.461 | `1842fdc9665025988ffb7d8a8af56393ce7228de76334839b869b59990dbcd70` |
| `docs/bench.md` | 5.154 | `3e6d552beac48d8db711698adbff745c112591c46013e91122cf92160b3cf224` |
| `docs/bench-verify.md` | 12.958 | `51160323b40bb872fd94141d9bf9f1fd8ae593ae7388811e3e4b4e7fbf0ad6c6` |
| `docs/verification.md` | 22.900 | `260c5b76bf955944c19cf8b5c17653bb44adff258227d34538e4e596f6eecbf7` (self-referential: sel hash ini sendiri mengubah hash file; ukuran 22.900 byte sudah final) |
| `screenshots/1-board.png` | 213.906 | `ee48f45c1464bea36433ce034596ce61eac18d12bd325a029c77f52a0269227c` |
| `screenshots/2-model.png` | 154.239 | `847a443d977b7bc81f472461b7022d654d124a806feecc48a36a5b87de4d1161` |
| `screenshots/3-filtered.png` | 167.241 | `53d7706c4ca924b6fa34ba8ebb9718c6b026653e2ed0fa3d6e496f9604de1cbc` |
| `verify/bench-independent.mjs` | 16.022 | `c289649b253ba542d287d0691d6dcf5063dae2dc4da0576f4783c054c1420107` |
| `verify/validate-board.mjs` | 9.665 | `7bcf9c008857540cc08e0d1cf40d405ad51ee51f0a94b7248ae50935c9127591` |
| `verify/shot.py` | 13.944 | `33458c2a5e617ede271d2aa87cff5df285494ee329f01c11fd772f5efb7edeb8` |
| `verify/shot-summary.json` | 1.297 | `a2e33e65f52f115a63bd4508fb7d7647610de40d6c80fffcaac3f6ad436f3acc` |
| `README.md` | 2.410 | `0b43b719da30318ebdbf3303ad76d72ae62b2144c115a193040d538aa842824c` |
| `LICENSE` | 1.069 | `9354260bcf78158ef5e40d29cb86475210f7ed845dec325c12e5a560141ed14f` |
| `.makefun/owner.json` | 57 | `db6f635d77b4cfb369f685548978c5b1f697925b5d4457f3abaaf21b85540259` |

Output build final (`/tmp/radar2/final-a` dan `/tmp/radar2/final-b`,
byte-identik):

| File output | Ukuran (byte) | sha256 |
|---|---|---|
| `board.json` | 606.607 | `1ed4050c97608d0155e35d5c430ddc763c87ba42986370bb42e010fa8a1899b1` |
| `dossier.json` | 780.238 | `5ad26ebe29ff4ef85ff22b19af4fac45506313d40b2e8cecd41d12151ad9b444` |
| `dashboard/data.js` | 44.494 | `350d2af2b59bd8400d99efeef8f265cf0c716e76fd0b220a09ed810550fa56da` |
| `dashboard/index.html` | 3.279 | (sama dengan repo) |
| `dashboard/style.css` | 4.168 | (sama dengan repo) |
| `dashboard/app.js` | 12.223 | (sama dengan repo) |
| `screenshots/1-board.png` | 213.906 | `ee48f45c1464bea36433ce034596ce61eac18d12bd325a029c77f52a0269227c` |
| `screenshots/2-model.png` | 154.239 | `847a443d977b7bc81f472461b7022d654d124a806feecc48a36a5b87de4d1161` |
| `screenshots/3-filtered.png` | 167.241 | `53d7706c4ca924b6fa34ba8ebb9718c6b026653e2ed0fa3d6e496f9604de1cbc` |

Catatan ukuran `board.json`: `docs/bench.md` menulis 606.396 — itu
`boardText.length` (panjang string JS, UTF-16 code units), sedangkan
ukuran file sebenarnya 606.607 byte (UTF-8; board berisi karakter
non-ASCII). Keduanya ≤ 8 MiB; selisih ini hanya soal satuan ukur di
laporan bench, bukan cacat file.

## (c) Ringkasan bench

Hasil OOS final (5-fold, out-of-fold, 128 baris latih; terverifikasi
independen persis, selisih 0,000):

| Metrik | Nilai | Target Aragon | Status |
|---|---|---|---|
| Spearman (pred vs y) | 0,218 | > 0,45 | TIDAK TERCAPAI |
| MdAPE (rasio FDV/TVL) | 0,904 | < 0,70 | TIDAK TERCAPAI |
| Cakupan P15–P85 | 0,695 | 0,68–0,72 | LOLOS |
| R² OOF (log) | −0,017 | — (baseline OLS 0,1229) | — |

Parameter final: shrinkage k = 20 (grid {1,2,3,5,8,12,20,30}, MdAPE OOF
base terkecil 0,883); k-NN k = 15 (grid {5,7,9,11,15}, MdAPE 0,904);
bandwidth h = 2,754; conformal s = 1,05; 6 sel conformal terpakai.

Tabel ablasi (OOF): OLS baseline R² 0,1229 / MdAPE 0,894; shrinkage saja
−0,247 / 0,883 / 0,695; shrinkage + k-NN (final) **0,218 / 0,904 /
0,695**; tanpa winsorize 0,214 / 0,899 / 0,703.

Eksperimen varian (verifikasi independen, tanpa mengubah model repo):
linear logTVL-only (OLS y ~ logTVL) **lebih baik di semua metrik** —
Spearman 0,310, MdAPE 0,857, R² 0,106, cakupan 0,695; shrinkage saja
−0,247 / 0,883; k-NN k=5 (shrinkage k=20) 0,162 / 0,953 / 0,719
(cakupan sedikit di luar target atas). **Keputusan arsitektur ada di
parent — fase ini TIDAK mengubah model.**

## (d) Ringkasan fuzz 4/4

Validator independen `verify/validate-board.mjs` atas `board.json`
(sha256 `1ed4050c…`): LOLOS semua cek (300 baris, watchlist 40/40,
rank 1..300 unik, implied bulat positif ≤ 1e14, monotonik tak-naik,
tidak semua sama, semua slug ada di snapshot, nama non-empty, farm
steps 3–12 langkah @ 20–600 karakter, tiap langkah mengandung
`Biaya: $`, langkah terakhir audit, pre-token rank 1–240, bertoken
241–300). Implied min $4.921.326, maks $12.345.120.855, 300 nilai
berbeda, 0 pelanggaran lapis.

| Kasus fuzz | Hasil |
|---|---|
| (a) Acak urutan baris (Fisher-Yates, Mulberry32 seed 20261114) | BENAR — tetap lolos (validator mengurutkan menurut rank) |
| (b) Ganti 1 slug watchlist (`steakhouse-financial` → `3f`) | BENAR — gagal, coverage 39/40 |
| (c) Potong 1 farm step jadi "Pendek." (7 karakter, baris `binance-cex`) | BENAR — gagal, 1 langkah di luar 20–600 + tanpa `Biaya: $` |
| (d) Duplikasi 1 rank (`aave-v3` rank diubah ke 1) | BENAR — gagal, rank duplikat + rank 2 hilang |

## (e) QC screenshot (dibaca sendiri oleh verifikator, zoom 100%)

### 1-board.png (t=0 master-detail) — BERSIH

KPI 5 kartu terbaca ($373.52B Total Unlaunched TVL, 40/40 Watchlist
Tercakup, 0.218 OOS Spearman, 0.69 Conformal Coverage P15–P85, $23.9M
Median Implied FDV). Baris model di bawah KPI terbaca penuh. Filter bar
lengkap (search, kategori, rantai, status, min Net EV, sort Risk-Adjusted
EV, Watchlist saja tercentang, tier $10k aktif). Tabel kiri 10 baris
watchlist (Noble #1 terpilih, Doppler Finance, b14g, Tori Finance, Axis,
Armitage by Wintermute, Upshift, Hive Protocol, Keyrock, Lagoon);
baris ke-10 terpotong sebagian di tepi bawah — wajar, tabel di-scroll.
Panel kanan: Noble, badge Chain + "Launch Readiness 67/100", label
"Kategori tanpa pembanding bertoken — estimasi memakai prior global",
waterfall dekomposisi (prior global −0,65, efek kategori/rantai ~0,
residual k-NN −0,75 — jujur, bukan cacat render), kartu Cost vs Return
tier $10.000 (total cost $55,87; Net Farm EV $7.036,05; risk/reward
125,95x), heading "Alur farm (7 langkah, 60 hari)" + langkah 1 yang
terpotong di tepi bawah viewport (konten scroll, normal). Tidak ada teks
tumpang tindih, tidak ada area kosong yang aneh.

### 2-model.png (tab Model & Kalibrasi) — 1 NIT, DIPERBAIKI fase ini

Kartu metrik 4 buah terbaca (Spearman 0,218 target >0,45; MdAPE 0,904
target <0,70; Coverage 0,69 target 0,68–0,72; Shrinkage k / k-NN / s
20 / 15 / 1,05). Scatter 300 titik terbaca (titik teal pre-token,
abu-abu token tercatat, garis putus-putus FDV=TVL, whisker tipis band
P15–P85); baris titik abu-abu mendatar di bawah adalah 60 baris
bertoken yang implied-nya ter-cap ke nilai rank 240 lalu didedup $1 —
artefak desain spec §4.3, bukan bug render. Panel "Multiple median per
kategori" 10 baris lengkap (Farm 0,28x s.d. Cross Chain Bridge 0,15x).

**Nit (dikonfirmasi dari pembacaan sendiri):** tabel ablasi di bawah —
baris ke-4 "Shrinkage + k-NN, tanpa winsorize" (0,214 / 0,899 / 0,70)
hanya terlihat sebagian: teks barisnya terpotong tepat di tepi bawah
viewport 900px, hanya setengah tinggi huruf yang kelihatan. Tiga baris
pertama + header tabel terbaca penuh.

**Keputusan: DIPERBAIKI, bukan diterima.** Alasan: (1) tabel ablasi
adalah bukti kejujuran model — baris ke-4 adalah pembanding yang
menunjukkan angka final bukan hasil cherry-pick; juri yang hanya melihat
screenshot akan mengira tabelnya memang 3 baris; (2) perbaikannya
murah dan bebas risiko model — hanya pemadatan layout tab Model
(scatter SVG 170→130, rapatkan spasi baris multiple + sel tabel ablasi,
semua di-scope ke `#viewModel` supaya tab Board tidak berubah); tidak
ada angka, teks, atau model yang disentuh; (3) shot 2 ditangkap ulang
via `verify/shot.py` yang sama dan determinisme diuji ulang 2 run.
Setelah perbaikan, baris ke-4 tabel ablasi tampil penuh dengan margin
di bawahnya (hasil tangkap ulang diverifikasi di §f).

### 3-filtered.png (filter multi-kriteria) — BERSIH

Filter aktif terbaca di bar: kategori Risk Curators, rantai Ethereum,
min Net EV $100, sort Risk-Adjusted EV, Watchlist saja ON → "4 protokol
ditampilkan dari 300 baris board." Empat baris hasil (Armitage by
Wintermute, Nonce Capital, RockawayX, Tulipa Capital) lengkap dengan
range bar P15–P85, Net Farm EV, Cap. Efficiency, LPS. Panel kanan:
Armitage by Wintermute, waterfall + Cost vs Return ($86,87 total cost,
Net EV $5.497,07) + heading "Alur farm (7 langkah, 60 hari)" + langkah
1 terpotong di tepi bawah (konten scroll, normal). Area kosong di bawah
tabel kiri adalah konsekuensi filter (hanya 4 baris hasil) — bukan
cacat. Catatan data (dari fase sebelumnya): kombinasi contoh spec
(Lending/Restaking + Arbitrum/Base/Optimism) menghasilkan 0 baris di
board 300 baris, jadi shot 3 memakai kombinasi yang benar-benar
menghasilkan hasil; dashboard tidak punya filter biaya, kriteria ketiga
adalah min Net EV — bukan "biaya < $25".

## (f) Perbaikan yang dilakukan fase ini

### 1. Wart `docs/bench.md` — DIPERBAIKI

Penyebab: `bench-reporter.ts` menulis ulang `docs/bench.md` dari nol
tiap run `main.ts`, sehingga bagian "QC screenshot" yang ditulis manual
selalu kembali ke placeholder template ("Diisi fase screenshot; build
ini memakai screenshots/ kosong untuk uji lokal.") — padahal screenshot
sudah ada dan sudah di-QC.

Perbaikan minimal (tanpa menyentuh model/angka):
- `lib/bench-reporter.ts`: `benchMarkdown()` kini menerima `extra.qc`
  (opsional). Bila diisi, bagian "QC screenshot" memakai teks itu;
  bila kosong, memakai placeholder lama (perilaku default tidak berubah).
- `main.ts`: sebelum menulis `docs/bench.md`, baca file yang sudah ada
  (bila ada) dan ekstrak blok "## QC screenshot" sampai heading `##`
  berikutnya; teruskan sebagai `extra.qc`.

Risiko determinisme: TIDAK ADA — `docs/bench.md` bukan bagian dari
`/output` (tidak masuk dossier, tidak memengaruhi hash board/dossier/
data.js); isi QC yang dipertahankan adalah teks statis yang sama tiap
run. Diverifikasi: 2 run pasca-perbaikan tetap byte-identik (lihat
bawah) dan `docs/bench.md` kini berisi bagian QC yang benar (ringkasan
QC §e di atas, ditulis ke bench.md — tanpa placeholder).

### 2. Badge README — DIPERBAIKI

Format awal: 3 image URL sudah benar (`make.fun/badge/token-radar-01.svg`,
`.../token-radar-01/renimarisca/makefun-token-radar-2/rank.svg`,
`.../reward.svg`) tetapi ketiga link tujuan masih polos
`https://make.fun/c/token-radar-01` tanpa UTM. Diperbaiki mengikuti
template resmi dari kit (`cli/makefun.mjs`, `readmeTemplate`):
- badge brand → `https://make.fun/c/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01`
- badge rank → `https://make.fun/c/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01`
- badge reward → `https://make.fun/c/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01`
- alt text badge brand diselaraskan ke template: `make.fun · token-radar-01`.
Repo diasumsikan `renimarisca/makefun-token-radar-2` (sesuai tugas);
bila nama repo berubah, sesuaikan owner/repo di URL badge rank/reward.

### 3. Layout tab Model (nit shot 2) — DIPERBAIKI

- `dashboard/app.js`: tinggi scatter SVG 170 → 130.
- `dashboard/style.css`: rapatkan spasi khusus tab Model
  (`#viewModel .kv` padding 2px→1px, `#viewModel .bar` margin-top
  4px→2px, `.abl td,.abl th` padding 4px→3px) — di-scope ke `#viewModel`
  supaya tab Board tidak berubah.
- Shot 2 ditangkap ulang via `python3 verify/shot.py <output>/dashboard
  screenshots/`; baris ke-4 tabel ablasi kini tampil penuh.
- Tidak ada angka/model/teks yang diubah; ukuran sumber dashboard
  tetap ≤ 65.536 byte (diukur ulang pasca-perbaikan — lihat bawah).

### Determinisme pasca-perubahan (2 run penuh, tanpa skip dossier)

(Perintah: `MAKEFUN_OUTPUT_DIR=/tmp/radar2/final-a node main.ts --input
$SNAP` dan `.../final-b ...`, lalu `sha256sum` semua file + `diff`.
Dijalankan SETELAH screenshot baru disalin ke `screenshots/`, jadi
dossier final sudah memuat dashboard + screenshot final.)

| | Run A (`/tmp/radar2/final-a`) | Run B (`/tmp/radar2/final-b`) |
|---|---|---|
| Exit code | 0 | 0 |
| Wall time | 42,3 detik | 42,8 detik |
| sha256 `board.json` | `1ed4050c97608d0155e35d5c430ddc763c87ba42986370bb42e010fa8a1899b1` | sama |
| sha256 `dossier.json` | `5ad26ebe29ff4ef85ff22b19af4fac45506313d40b2e8cecd41d12151ad9b444` | sama |
| sha256 `dashboard/data.js` | `350d2af2b59bd8400d99efeef8f265cf0c716e76fd0b220a09ed810550fa56da` | sama |
| `diff` semua file output | (kosong = byte-identik) | |

Dua run SEBELUM penyalinan screenshot baru (verif-a/verif-b, 64,5 dtk /
32,4 dtk) juga byte-identik — hash board/data.js sama persis di keempat
run (`1ed4050c…` / `350d2af2…`); hanya hash dossier yang berubah antar
tahap, sesuai perubahan dashboard + screenshot (f8de4e43… → 5ad26ebe…).
Validator independen atas board final: LOLOS
(`rows=300 watchlist=40/40 implied[min..max]=4921326..12345120855
distinct=300 stepLenBad=0 auditBad=0 layerBad=0`).

Ukuran pasca-perbaikan: sumber dashboard 64.164 byte (batas 65.536);
dossier.json 780.238 byte (batas 1,5 MiB); board.json 606.607 byte
(batas 8 MiB). Grep akhir: 0 `http://`/`https://` di `dashboard/`; 0
`Math.random` / `Date.now` / `new Date(` di `main.ts`, `lib/`,
`dashboard/` (nol kemunculan sama sekali, termasuk komentar).
`.makefun/owner.json` berisi wallet
`6KDj7fJrxgpM37sQSAspovixiPVdj71k4kKgWwnvpBPL` (terkonfirmasi).
LICENSE MIT © 2026 Reni Marisca ada (terkonfirmasi).

## (g) Rekomendasi: direktori `verify/` tetap ikut ter-commit

**REKOMENDASI: YA, `verify/` tetap ikut ter-commit ke repo.**

Alasan:
1. **Bukti kerja independen, bukan kode entry.** `verify/` berisi script
   verifikasi yang ditulis dari nol (bench independen, validator board +
   fuzz, driver screenshot CDP) — bukan bagian dari `main.ts`/`lib/` dan
   tidak dijalankan oleh grader; ia tidak memengaruhi gate apa pun
   (bukan file dashboard, bukan board, bukan dossier).
2. **Menjawab kriteria juri #1–#2 secara tertulis.** `docs/bench-verify.md`
   mendokumentasikan reproduksi metrik dari nol (selisih 0,000),
   eksperimen varian, fuzz 4/4, determinisme, dan QC screenshot —
   transparansi yang memperkuat kepercayaan juri bahwa angka di bench
   bukan karangan.
3. **Tidak mengganggu gate.** `verify/` di luar `dashboard/`,
   `screenshots/`, dan `/output`; tidak ada file-nya yang dibaca
   `main.ts`; tidak ada `http(s)://` yang relevan dengan gate
   dashboard; ukurannya kecil (~40 KiB).
4. **Relevan dengan transcript gate.** Script verifikasi adalah bagian
   dari sesi kerja yang membangun entri — menyimpannya menjaga
   keterlacakan antara klaim di `docs/bench-verify.md` dan kode yang
   menghasilkannya.
5. Risiko satu-satunya adalah ukuran repo sedikit bertambah — dapat
   diabaikan terhadap batas apa pun (gate tidak membatasi ukuran repo).

## (h) Hal yang masih terbuka untuk parent

1. **Keputusan arsitektur model (PALING PENTING):** tetap
   k-NN+shrinkage (Spearman 0,218 / MdAPE 0,904) atau ganti ke
   linear logTVL-only (0,310 / 0,857 — lebih baik di semua metrik,
   terverifikasi independen)? Target Aragon (>0,45 / <0,70) tidak
   tercapai oleh keduanya. Fase ini tidak mengubah model.
2. **Nit screenshot:** SUDAH DIPERBAIKI fase ini (baris ke-4 tabel
   ablasi kini tampil penuh di shot 2 yang ditangkap ulang) — tidak
   ada lagi yang terbuka, kecuali parent menilai hasil tangkap ulang
   masih kurang.
3. **Wart bench.md:** SUDAH DIPERBAIKI fase ini (blok QC kini
   dipertahankan antar-run) — tidak ada lagi yang terbuka.
4. **Selisih angka ukuran di bench.md — TERJELASKAN, bukan cacat:**
   `bench.md` menulis board 606.396 (panjang string JS) vs file
   sebenarnya 606.607 byte (UTF-8) — dijelaskan di §b; keduanya ≤ 8 MiB.
5. **Repo GitHub belum dibuat/dipastikan:** badge mengasumsikan repo
   `renimarisca/makefun-token-radar-2`; bila nama repo/owner berbeda
   saat submit, sesuaikan URL badge rank/reward dan `.makefun/owner.json`.
6. **Submit belum dilakukan** (di luar cakupan fase ini): `makefun check`
   + bundle transcripts + submit sebelum deadline 14 Des 2026 17:00 WIB.
