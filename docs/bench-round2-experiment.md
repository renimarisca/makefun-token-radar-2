# Bench Ronde 2 — Eksperimen Perbaikan Model (akun 2)

Tanggal acuan: 2026-11-14 (snapshot DefiLlama beku). Eksperimen independen,
ditulis dari nol dari `docs/spec.md` (§3, §3.5, §3.6) — tidak mengimpor `lib/`
repo dan tidak menyalin `verify/bench-independent.mjs`.
Script: `verify/exp-round2.mjs` (Node 22 stdlib-only, tanpa `Math.random` /
`Date.now`). Runtime ~40 detik.

## Protokol OOF (sama persis untuk semua varian)

- Training: 128 baris (`mcap_usd > 0` dan `tvl_usd > 0`), urut `slug`,
  fold = `index % 5`. Target `y = log10(mcap/TVL)`.
- Statistik fold (winsorize `change_7d` p5–p95, median umur, rank/z k-NN,
  bandwidth `h`, grup shrinkage) dihitung **hanya dari fold-train**.
- Metrik: Spearman (pred vs `y`), MdAPE pada rasio (`|10^ŷ − 10^y| / 10^y`),
  R² log, cakupan split-conformal P15–P85 per sel
  (tercile `logTVL` × ukuran kategori, sel `n < 10` → fallback global;
  grid `s ∈ {0,85; 0,9; 0,95; 1,0; 1,05; 1,1; 1,2}` dipilih atas OOF
  dengan target cakupan 0,70, tie-break `s` terkecil).

## 1) Reproduksi klaim round 1 — COCOK PERSIS, selisih 0

| Model | Klaim | Reproduksi | Selisih |
|---|---|---|---|
| Shrinkage (k=20) + k-NN (k=15) — Spearman | 0,218 | **0,218** | 0 |
| — MdAPE | 0,904 | **0,904** | 0 |
| — R² OOF | −0,017 | **−0,017** | 0 |
| — cakupan P15–P85 | 0,695 | **0,695** | 0 |
| — `s` conformal / sel | 1,05 | **1,05 / 6 sel** | 0 |
| — bandwidth `h` | 2,754 | **2,754** | 0 |
| Linear logTVL-only OLS — Spearman | 0,310 | **0,310** | 0 |
| — MdAPE | 0,857 | **0,857** | 0 |
| — R² OOF | 0,106 | **0,106** | 0 |
| Shrinkage saja (k=20) — Spearman / MdAPE | −0,247 / 0,883 (bench.md) | **−0,247 / 0,883** | 0 |

Grid search terkonfirmasi: shrinkage `k=20` (MdAPE base-only terkecil:
k=1→0,909; 2→0,904; 3→0,899; 5→0,888; 8→0,884; 12→0,884; **20→0,883**;
30→0,885); k-NN `k=15` (5→0,953; 7→0,940; 9→0,945; 11→0,916; **15→0,904**).
Training set terkonfirmasi: n=128, 16 baris dibuang
(`ailayer-farm, autofarm, autofinance, blazestake, cvault-finance, geth,
moneyonchain, multichain, orbit-bridge, phemex, piku-finance, radpie, realms,
sierra-protocol, weex, yieldnest`); y median −0,670, mean −0,650,
min −3,599, max 2,602.

## 2) Varian (b): OLS fitur-lengkap

Fitur (12 parameter, intercept + 11): `logTVL`, `logTVL²`, HHI proxy
(`1/n_chains`), `n_chains` (clip 1..12), 5 share-chain biner
(Ethereum, Solana, Base, Arbitrum, Sui), `change_7d` winsorized
(p5–p95 fold-train; `null`→0), `log10(1+age_days)` (`null`→median umur
fold-train). OLS via normal equations + eliminasi Gauss (partial pivoting);
ganjal diagonal 1e-8 tidak pernah terpakai (0× — matriks terdefinisi baik).

Koefisien (training penuh): int=4,684; logTVL=−0,730; logTVL²=0,012;
HHI=0,525; n_chains=0,030; eth=0,033; sol=−0,209; base=−0,136; arb=0,436;
sui=0,562; chg7w=−0,007; logAge=−0,353.
Statistik training penuh: `change_7d` p5=−17,70, p95=0,55; median umur 1000 hari.

**Ketersediaan fitur — dokumentasi wajib:** snapshot hanya punya 10 field
(`slug, name, category, chains, tvl_usd, change_7d, mcap_usd, listed_at,
gecko_id, symbol`). **TIDAK ada** `staking` / `pool2` / `borrowed` /
`chainTvls`, sehingga fitur "split TVL non-organik" **tidak tersedia dan
tidak dipakai** — tidak ada field yang dikarang.

## 3) Tabel perbandingan lengkap (OOF)

| # | Varian | Spearman | MdAPE | R² | Cakupan | s | Sel |
|---|---|---|---|---|---|---|---|
| 1 | **Linear logTVL-only OLS** | **0,310** | **0,857** | **0,106** | 0,695 | 1,05 | 6 |
| 2 | OLS fitur-lengkap (b) | 0,244 | 0,864 | 0,006 | 0,711 | 1,10 | 6 |
| 3 | Shrinkage (k=20) + k-NN (k=15) — round 1 | 0,218 | 0,904 | −0,017 | 0,695 | 1,05 | 6 |
| 4 | Shrinkage saja (k=20) | −0,247 | 0,883 | −0,074 | 0,695 | 1,05 | 6 |

Kriteria pemenang (sesuai tugas): Spearman dulu, lalu MdAPE, lalu R².

## Pemenang: Linear logTVL-only OLS

Alasan jujur: model ini menang di **ketiga** kriteria utama sekaligus —
Spearman tertinggi (0,310 vs 0,244 varian b dan 0,218 round 1),
MdAPE terendah (0,857 vs 0,864 / 0,904), R² tertinggi (0,106 vs 0,006 /
−0,017). Model yang "kelihatan canggih" (shrinkage + k-NN) kalah di semua
metrik; varian (b) fitur-lengkap juga kalah dari logTVL-only — 10 fitur
tambahan di n=128 justru menambah noise (R² ambruk dari 0,106 ke 0,006).
Satu-satunya metrik di mana varian (b) unggul adalah cakupan conformal
(0,711 vs 0,695), tapi itu bukan kriteria utama dan keduanya lolos
rentang target 0,68–0,72.

**Kalibrasi conformal pemenang:** `s = 1,05`, cakupan OOF 0,695,
6 sel, tercile logTVL [7,09; 7,90], q15 global −0,917, q85 global 0,818.
**Kalibrasi conformal varian (b):** `s = 1,10`, cakupan OOF 0,711,
6 sel, tercile logTVL sama, q15 global −0,834, q85 global 0,869.

**Catatan keras:** pemenang pun **MASIH GAGAL target Aragon**
(Spearman >0,45; MdAPE <0,70) — Spearman 0,310 dan MdAPE 0,857.
Hanya cakupan yang lolos. Ronde 2 memperbaiki model (0,218→0,310 Spearman;
0,904→0,857 MdAPE) tapi jarak ke target masih besar. Ini angka riil OOF,
bukan target — jangan dipakai sebagai klaim lolos.

## 4) Audit klasifikasi pre-token (aturan baru)

Aturan lama: pre-token = `mcap_usd == null`; bertoken = `mcap_usd != null`.
Aturan baru: launched = punya `symbol` **ATAU** `gecko_id` (walau `mcap`
null); pre-token = TIDAK punya `symbol` DAN TIDAK punya `mcap` DAN TIDAK
punya `gecko_id`.

| Hitungan | Nilai |
|---|---|
| Total protokol | 758 |
| Aturan lama: pre-token / bertoken | 614 / 144 |
| **Aturan baru: pre-token / launched** | **342 / 416** |
| Punya `symbol` tapi `mcap` null | **272 — KLAIM PARENT TERVERIFIKASI PERSIS** |
| Punya `gecko_id` tapi `mcap` null | 14 (semuanya juga punya `symbol`) |
| Punya `symbol`, `mcap` null, `gecko_id` null | 258 |
| Punya `gecko_id` tapi `symbol` null & `mcap` null | 0 |
| Bertoken lama (`mcap != null`) tanpa `symbol` maupun `gecko_id` | 0 |
| Watchlist 40 slug tetap pre-token (aturan baru) | **40/40 — OK** |
| Dari 272 itu, masuk 200 pre-token TVL teratas (aturan lama, inkl. watchlist) | 103 |

**Dampak ke komposisi board (hitungan yang benar):** segmen B spec §4.1
adalah pre-token **di luar watchlist**, 200 TVL teratas — dan 29 slug
watchlist menempati 200 teratas lama, jadi angka 103 di atas bukan angka
board. Hitungan board yang benar: **121 dari 200 baris segmen B lama
BUKAN pre-token di bawah aturan baru** dan harus diganti. Contoh terdepak:
`binance-cex` (TVL $116,08 Miliar), `layerzero-v2` ($17,67 Miliar),
`aave-v3` ($14,36 Miliar), `morpho-blue` ($10,41 Miliar),
`hyperliquid-bridge` ($5,99 Miliar). Pengganti TVL teratas: `toobit`
($61 jt), `jagpool-staked-sol` ($61 jt), `arcus-perps` ($60 jt),
`bydfi` ($60 jt), `usdcx` ($57 jt). TVL batas bawah segmen B jatuh dari
$62.867.324 menjadi $14.899.908 — board di bawah aturan baru jauh lebih
"kecil" di ekornya.

**Cek spesifik `aave-v3`:** `symbol="AAVE"`, `gecko_id=null`,
`mcap_usd=null`, `tvl_usd=14.360.811.785` → aturan lama: pre-token;
aturan baru: **launched** (keluar dari board pre-token).

## Implikasi untuk parent

1. **Model:** ganti model final ke linear logTVL-only OLS bila ronde ini
   diadopsi — tapi sadari target Aragon tetap tidak tercapai; ronde 3
   perlu ide baru (bukan sekadar tambah fitur ke OLS — varian (b)
   membuktikan tambah fitur memperburuk hasil di n=128).
2. **Klasifikasi:** aturan baru mengubah 272 protokol dari pre-token
   menjadi launched dan mengganti 121/200 baris segmen B; watchlist
   aman (40/40). Keputusan mengadopsi aturan baru berdampak besar pada
   board dan harus diputuskan sebelum rebuild — spec §4.1 dan LPS §3.7
   (komponen "tanpa token tercatat" 40 poin) juga perlu diselaraskan
   bila aturan baru dipakai.
3. File yang ditulis ronde ini: `verify/exp-round2.mjs`,
   `docs/bench-round2-experiment.md` (dokumen ini). Tidak ada file lain
   yang diubah.
