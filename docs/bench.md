# Bench — Token Launch Radar (akun 2)

Tanggal acuan: 2026-11-14 (snapshot DefiLlama beku). Semua angka di bawah ini hasil komputasi build, bukan target.

## Training set

- Protokol bertoken di snapshot: 144; efektif dipakai training: **128** (mcap_usd > 0 dan tvl_usd > 0).
- **Dibuang 16 baris** karena mcap_usd 0 atau -1 (log10 tak terdefinisi, bukan diimputasi): ailayer-farm, autofarm, autofinance, blazestake, cvault-finance, geth, moneyonchain, multichain, orbit-bridge, phemex, piku-finance, radpie, realms, sierra-protocol, weex, yieldnest.
- Target y = log10(mcap/TVL): median -0,670; mean -0.650; min -3.599; max 2.602.
- Pre-token di snapshot (aturan baru: tidak punya symbol DAN tidak punya mcap DAN tidak punya gecko_id): 342 protokol, total TVL $135.80 miliar; watchlist TVL $12.93 miliar.

## Model final (ronde 2, diputuskan 28 Nov 2026)

- **Linear logTVL-only OLS: ŷ = 3.025 − 0.478 · log10(TVL)**, di-fit atas 128 baris training. Satu-satunya fitur adalah log10(TVL); tidak ada fitur kategori/rantai/umur/momentum.
- Alasan ganti model (eksperimen docs/bench-round2-experiment.md, verify/exp-round2.mjs, protokol OOF identik untuk semua varian): OLS logTVL-only menang di ketiga kriteria utama sekaligus — Spearman tertinggi (0,310 vs 0,244 OLS fitur-lengkap dan 0,218 shrinkage+kNN ronde 1), MdAPE terendah (0,857 vs 0,864 / 0,904), R² tertinggi (0,106 vs 0,006 / −0,017). Model yang "kelihatan canggih" (shrinkage + k-NN) kalah di semua metrik; 10 fitur tambahan di n=128 justru menambah noise (R² ambruk dari 0,106 ke 0,006).
- Hierarchical shrinkage + k-NN residual ronde 1 DIHAPUS dari jalur hitung (bukan sekadar dinonaktifkan); angka OOF-nya tetap tercatat di tabel ablasi sebagai pembanding.
- Kalibrasi split-conformal per sel (tercile log TVL x ukuran kategori), faktor skala s = 1.05 dipilih atas OOF lalu dibekukan; 6 sel.
- Asumsi yang ditulis eksplisit: FDV didekati mcap tercatat; biaya bridge non-Ethereum adalah estimasi asumsi implementasi. HHI/share rantai sudah tidak dipakai (bukan fitur model linear) — snapshot memang tidak punya chainTvls/staking/pool2/borrowed.

## Hasil OOS (5-fold, out-of-fold)

| Metrik | Nilai | Target Aragon | Status |
|---|---|---|---|
| Spearman (pred vs y) | 0.310 | > 0,45 | TIDAK TERCAPAI |
| MdAPE (rasio FDV/TVL) | 0.857 | < 0,70 | TIDAK TERCAPAI |
| Cakupan P15–P85 | 0.695 | 0,68–0,72 | LOLOS |
| R2 OOF (log) | 0.106 | — (baseline OLS 0,1229) | — |

**Catatan jujur: model final MASIH GAGAL target Aragon** (Spearman 0,310 < 0,45; MdAPE 0,857 > 0,70); hanya cakupan yang lolos. Ronde 2 memperbaiki model (0,218→0,310 Spearman; 0,904→0,857 MdAPE) tapi jarak ke target masih besar. Angka di atas adalah hasil OOF riil, bukan klaim lolos.

## Tabel ablasi (OOF)

| Model | Spearman | MdAPE | R² | Cakupan P15–P85 |
|---|---|---|---|---|
| OLS (baseline Aragon) | — (R2 0,1229) | 0,894 | 0,1229 | — |
| **Linear logTVL-only OLS (final)** | **0.310** | **0.857** | **0.106** | **0.695** |
| OLS fitur-lengkap (12 parameter) | 0.244 | 0.864 | 0.006 | 0.711 |
| Hierarchical shrinkage + k-NN residual (ronde 1) | 0.218 | 0.904 | -0.017 | 0.695 |
| Hierarchical shrinkage saja | -0.247 | 0.883 | -0.074 | 0.695 |

Angka varian non-final diukur verify/exp-round2.mjs atas protokol OOF yang sama persis (reproduksi klaim ronde 1 selisih 0); lihat docs/bench-round2-experiment.md.

## Board & determinisme

- Board 300 baris: 40 watchlist + 200 pre-token TVL teratas + 60 launched TVL teratas; ranking 2 lapis (pre-token 1–240, launched 241–300, cap ke nilai rank 240, dedup $1). Pre-token/launched mengikuti aturan baru (launched = punya symbol ATAU gecko_id, walau mcap null; pre-token = tidak punya ketiganya) — 121/200 baris segmen B ronde 1 diganti; TVL batas bawah segmen B jatuh $62,87 jt → $14,90 jt; contoh terdepak: binance-cex, layerzero-v2, aave-v3, morpho-blue, hyperliquid-bridge.
- data.js memuat farm_steps lengkap untuk 10 teratas view default (watchlist + sort Risk-Adjusted EV tier $10k, yang dirender di t=0) + board rank #1; farm lengkap semua 300 baris ada di board.json.
- Median implied FDV (P50) 240 pre-token: $11,930,868.
- Ukuran: board.json 601338 byte; sumber dashboard 63429 byte (batas 65.536); dossier.json 775460 byte (batas 1,5 MiB).
- Dua run: wall time diukur dengan perintah `time` di luar program (tanpa jam dinding di kode); sha256 board.json ac3d1b9ec12d849b9a785d2f10099cf5558716a66ad6799b7a01eeedf98312d8; data.js ca1b22dabc2024a0856b98b8fa0c89e34217cdda18e421e9e90411880bc1d837; dossier.json c9c36b7271a626c15c771cafdf6aac1ff7ba828ee59be25244c0df94bf925229 (harus identik antar run).

## Drift dashboard vs board.json (perbaikan presisi, 28 Nov 2026)

- Cacat verifikasi ronde 2 (SEDANG): Net EV dashboard menyimpang dari `board.json` — median |drift| 1,97%, maks 7,05%, 208/300 baris >1% (niza: dashboard $9.650,73 vs board $9.015,35, +7,05%). Penyebab: pool rate disimpan 2 desimal di `data.js` (rate 0,075 → 0,08 = +6,7% pool), ditambah logTVL 2 desimal (~1,1% galat TVL) dan logika borrow app.js yang exact-match sehingga "CDP Manager" dan "Collateral Markets" kehilangan biaya borrow $48,08.
- Perbaikan (tidak menyentuh model/board — hash board.json tetap ac3d1b9e…): pool disimpan EKSAK dalam $ bulat di `data.js` (bukan rate), logTVL ×10000, rasio P15/P85 3 desimal, dan `app.js` memakai logika borrow substring yang sama persis dengan `usesBorrow()` di `lib/cost-table.ts` (`borrowCats` dihapus dari `data.js`). Biaya: sumber dashboard 61.242 → 63.429 byte (margin 2.107 byte ke batas 65.536).
- Sesudah perbaikan (replikasi rumus `app.js` atas `data.js`, 300 baris, tier $10k): **median |drift| 0,0051%, maks 0,0126%, 0/300 baris >1% — LOLOS** (syarat: median <1% dan maks <1%). Contoh: niza $9.014,72 vs board $9.015,35 (0,007%); Keyrock $6.937,41 vs $6.936,64 (0,011%). TVL tampil di panel detail vs langkah farm: maks 0,0114% (sebelumnya ~1,1% untuk Armitage: $102,3M vs $103.480.212; kini $103,5M vs $103.480.212).
- Efek samping yang benar: urutan sort Risk-Adjusted EV dashboard kini sama persis dengan board untuk 10 teratas watchlist — baris #1 t=0 berubah dari Keyrock menjadi Noble ($7.239,37; board $7.239,58), dan topFarm tetap cocok.
- Harness: `verify/shot.py` `read_ev()` kini membaca baris terpilih (`tr.sel`, fallback baris pertama) + mencatat slug terpilih; uji tier toggle kini membandingkan protokol yang sama: Noble $7.239,37 ($10k) → $36.203,05 ($50k) → $722,54 ($1k) → $7.239,37 ($10k), baris = detail di semua tier.
- Angka model TIDAK berubah: Spearman 0,310 / MdAPE 0,857 / R² 0,106 / coverage 0,695.

## QC screenshot

- Dibaca sendiri 28 Nov 2026, zoom 100%, dari dashboard yang dirender app.js (bukan mockup) — rebuild pasca-perbaikan presisi drift (pool eksak + logTVL ×10000 + borrow substring).
- 1-board.png (t=0): KPI 5 kartu tanpa anotasi target ($135,80B / 40/40 / 0,310 / 0,69 / $11,9M), filter bar, tabel 10 baris watchlist (Noble #1 terpilih, $7.239,37 — berubah dari Keyrock karena sort Risk-Adjusted EV dashboard kini sama persis dengan board setelah perbaikan presisi), panel kanan waterfall linear (Intercept 3,02 + efek logTVL −0,76) + Cost vs Return (Net EV $7.239,37 = angka baris tabel) + "Alur farm (7 langkah, 60 hari)" — bersih, tanpa teks tumpang tindih. TVL waterfall $83,0M konsisten dengan langkah farm $83.040.073. Baris ke-10 tabel dan langkah farm 1 terpotong di tepi bawah viewport (konten scroll, normal).
- 2-model.png (tab Model & Kalibrasi): 4 kartu metrik tanpa anotasi target (Spearman 0,310 / MdAPE 0,857 / coverage 0,69 / intercept 3,025 / slope −0,478 / s 1,05), scatter 300 titik + band P15–P85 + garis FDV=TVL, panel multiple median 10 kategori, tabel ablasi 5 baris (OLS Aragon, linear final, OLS fitur-lengkap, shrinkage+kNN ronde 1, shrinkage saja) — SEMUA tampil penuh. Baris titik abu-abu mendatar di bawah scatter adalah 60 baris launched yang implied-nya ter-cap ke nilai rank 240 lalu didedup $1 (artefak desain spec §4.3, bukan bug render).
- 3-filtered.png: filter Risk Curators + Ethereum + min Net EV $100 + watchlist ON → 4 baris hasil; detail Armitage by Wintermute lengkap (waterfall, Cost vs Return $6.330,84 = angka baris tabel, 7 langkah farm). TVL waterfall $103,5M kini konsisten dengan langkah farm $103.480.212 (sebelum perbaikan: $102,3M). Kombinasi contoh spec (Lending/Restaking + Arbitrum/Base/Optimism) menghasilkan 0 baris di board 300 baris, jadi dipakai kombinasi yang benar-benar menghasilkan hasil.
- Uji klik tier toggle (shot.py, read_ev sudah baca tr.sel): Noble $7.239,37 ($10k) → $36.203,05 ($50k) → $722,54 ($1k) → $7.239,37 ($10k); baris terpilih = panel detail di semua tier — BERFUNGSI.

## Catatan

- Bila ada target di atas yang TIDAK TERCAPAI, angka riil tetap ditulis apa adanya; ronde 3 perlu ide baru (bukan sekadar tambah fitur ke OLS — varian fitur-lengkap membuktikan tambah fitur memperburuk hasil di n=128).
