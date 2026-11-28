# Token Launch Radar — akun 2 (@reni)

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/c/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/renimarisca/makefun-token-radar-2/rank.svg)](https://make.fun/c/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/renimarisca/makefun-token-radar-2/reward.svg)](https://make.fun/c/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

> Bounty: [token-radar-01 di make.fun](https://make.fun/c/token-radar-01) — pot $1.325, deadline 14 Des 2026 17:00 WIB.
> Repo ini diasumsikan bernama `makefun-token-radar-2` di akun `renimarisca`; bila nama repo berubah, sesuaikan badge di atas.

Radar ini menjawab: kalau sebuah protokol yang belum mencatat token akhirnya
meluncurkan token hari ini, dengan rekam jejak TVL-nya yang sekarang, berapa
nilai token itu — dan apa yang harus dilakukan pembaca untuk farming sebelum
peluncuran?

## Cara kerja (ringkas)

- **Model (ronde 2):** OLS linear logTVL-only atas `log10(FDV/TVL)` —
  ŷ = a + b·log10(TVL), di-fit pada 128 protokol bertoken yang mcap-nya
  valid (16 baris mcap 0/−1 dibuang, log tak terdefinisi). Menggantikan
  Hierarchical Shrinkage + k-NN ronde 1 (eksperimen
  `docs/bench-round2-experiment.md`: OLS logTVL-only menang di Spearman,
  MdAPE, dan R² OOF). Interval split-conformal P15–P85 per sel
  ketidakpastian.
- **Board:** 300 baris — 40 watchlist + 200 pre-token TVL teratas + 60
  launched TVL teratas. Ranking dua lapis: pre-token rank 1–240, launched
  rank 241–300 sebagai pembanding (cap ke nilai rank 240). Klasifikasi
  ronde 2: launched = punya symbol ATAU gecko_id (walau mcap null);
  pre-token = tidak punya ketiganya.
- **Farm plan:** 10 playbook per kategori, 7 langkah tiap protokol, biaya
  deterministik per rantai, langkah terakhir selalu audit biaya & EV 60 hari.
- **Dashboard:** master-detail yang sudah terbuka di t=0, KPI strip, tier
  modal $1k/$10k/$50k yang menghitung ulang client-side, sort/filter, dan tab
  "Model & Kalibrasi".

## Menjalankan

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-ke-snapshot.json>
```

Node 22, stdlib-only, tanpa network. Dua run harus byte-identik.

## Dokumen

- `docs/spec.md` — spesifikasi desain lengkap
- `docs/bench.md` — hasil bench OOS riil (ditulis otomatis tiap build)
- `docs/design.md` — ringkasan desain
