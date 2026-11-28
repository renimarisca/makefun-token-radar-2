# Design — Token Launch Radar (akun 2)

Ringkasan desain (ditulis ulang dari `docs/spec.md`; spec adalah rujukan final).

## Pertanyaan & jawaban

Kalau protokol yang belum mencatat token meluncurkan token hari ini, berapa
nilainya — dan apa yang dilakukan pembaca sebelumnya? Jawaban berupa model
statistik di atas snapshot yang sama, bukan daftar nama yang di-hardcode.

## Model (ronde 2)

- Target `y = log10(mcap/TVL)`; FDV didekati mcap tercatat DefiLlama.
- OLS linear logTVL-only: `ŷ = a + b·log10(TVL)` atas 128 baris training.
  Satu-satunya penjelas adalah log TVL — kategori, rantai, umur, dan
  momentum tidak dipakai model (hanya komponen Launch Readiness Score).
- Alasan ganti model (eksperimen `docs/bench-round2-experiment.md`): OLS
  logTVL-only menang di ketiga kriteria OOF sekaligus (Spearman 0,310 vs
  0,218 shrinkage+kNN ronde 1; MdAPE 0,857 vs 0,904; R² 0,106 vs −0,017);
  OLS fitur-lengkap (12 parameter) juga kalah (0,244 / 0,864 / 0,006).
  Shrinkage hierarkis + k-NN residual ronde 1 dihapus dari jalur hitung.
- GBDT ditolak: n latih hanya 128, tree mudah overfit dan butuh tuning
  stokastik; OLS deterministik dan interpretabel (koefisien bisa dibaca juri).
- Interval split-conformal P15–P85 per sel (tercile log TVL × ukuran kategori),
  skala `s` dipilih atas OOF lalu dibekukan.
- Klasifikasi ronde 2: launched = punya symbol ATAU gecko_id (walau mcap
  null); pre-token = tidak punya symbol DAN tidak punya mcap DAN tidak punya
  gecko_id. Dampak: 121/200 baris segmen B ronde 1 diganti; batas bawah TVL
  segmen B $62,87 jt → $14,90 jt.

## Board

300 baris, ranking dua lapis. Pre-token diurutkan nilai P50; bertoken di bawah
mereka apa pun nilainya, cap ke nilai rank 240, dedup $1 agar monotonik dan
tidak semua sama. Tiap baris: farm plan 7 langkah, LPS, pool airdrop, Net EV.

## Farm

Sepuluh playbook per kategori (Derivatives, Liquid Staking/Restaking, Lending/
CDP, Bridge, Dexs, Yield, RWA, Basis Trading, Risk Curators, generik).
Biaya per rantai dari tabel deterministik; borrow 4,5% stable, lockup 3%;
durasi 60 hari; langkah terakhir audit biaya & EV dengan P15/P50/P85.

## Dashboard — "Ledger / arsip dagang"

Kertas `#F7F2E7`, tinta `#1C2733`, tembaga `#9A5B13`, teal `#1F6F6B`,
bata `#A33B2E`. Heading Georgia serif, angka monospace, tanpa font/framework
eksternal, tanpa network. Master-detail split-pane 60/40, sudah terbuka di
t=0 dengan protokol #1 terpilih; KPI strip 5 kartu; tier toggle menghitung
ulang client-side; tab kedua menampilkan scatter, band P15–P85, dan multiple
per kategori.

## Determinisme

Satu-satunya tanggal: `as_of` snapshot. Fold CV = index % 5 atas urutan slug.
Semua sort memakai tie-breaker slug. Tanpa `Math.random()` / `Date.now()`.
Output directory dibuat dulu, isinya dihapus per-file (direktorinya sendiri
tidak pernah dihapus).
