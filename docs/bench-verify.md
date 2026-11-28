# Bench Verify — Token Launch Radar (akun 2)

Verifikasi independen fase BENCH/FUZZ + SCREENSHOT, 28 Nov 2026.
Script verifikasi (ditulis dari nol, tidak memakai ulang script builder):
`verify/bench-independent.mjs` (bench + varian + diagnostik),
`verify/validate-board.mjs` (validator board + harness fuzz),
`verify/shot.py` (screenshot CDP + uji tier toggle).
Semua tanpa `Math.random()` / `Date.now()`.

## 0. Reproduksi (perintah persis)

```sh
cd ~/workspace/makefun-token-radar-account2
SNAP=~/workspace/makefun-kit/token-radar-01-kit/token-radar-01-kit/input/snapshot.json
node verify/bench-independent.mjs "$SNAP"            # ~27–39 detik
node verify/validate-board.mjs "$SNAP" /tmp/radar2/det-a/board.json --fuzz
MAKEFUN_OUTPUT_DIR=/tmp/radar2/det-a node main.ts --input "$SNAP"   # run determinisme A
MAKEFUN_OUTPUT_DIR=/tmp/radar2/det-b node main.ts --input "$SNAP"   # run determinisme B
(cd /tmp/radar2/det-a && find . -type f | sort | xargs sha256sum) > /tmp/radar2/sha-a.txt
(cd /tmp/radar2/det-b && find . -type f | sort | xargs sha256sum) > /tmp/radar2/sha-b.txt
diff /tmp/radar2/sha-a.txt /tmp/radar2/sha-b.txt   # harus kosong
python3 verify/shot.py /tmp/radar2/det-a/dashboard screenshots/    # butuh Chrome sandbox + policy WebGL
```

Lingkungan: Node v24.22.1, Chrome `/opt/meta-chromium/chrome`,
PIL 10.2.0. Semua run verifikasi memakai snapshot yang sama
(`as_of` 2026-11-14, 758 protokol, watchlist 40).

## 1. Bench independen — reproduksi metrik OOS dari nol

Metode: reimplementasi mandiri dari `docs/spec.md` (§3.2–§3.6) — training 128
baris, fitur §3.4, rank/z-score, shrinkage 0,6 kategori + 0,4 ekosistem,
k-NN Gaussian, conformal per sel, fold = index % 5 atas urutan slug.
Tidak mengimpor satu pun modul `lib/`.

| Metrik (5-fold OOF) | Verifikasi independen | Klaim builder (`docs/bench.md`) | Selisih |
|---|---|---|---|
| Spearman | 0,218 | 0,218 | 0,000 |
| MdAPE | 0,904 | 0,904 | 0,000 |
| Cakupan P15–P85 | 0,695 | 0,695 | 0,000 |
| R² OOF (log) | −0,017 | −0,017 | 0,000 |
| Shrinkage k (grid {1,2,3,5,8,12,20,30}) | 20 (MdAPE base 0,883) | 20 | sama |
| k-NN k (grid {5,7,9,11,15}) | 15 (MdAPE 0,904) | 15 | sama |
| Bandwidth h | 2,754 | 2,754 | 0,000 |
| Conformal s | 1,05 | 1,05 | sama |
| Sel conformal terpakai | 6 | — | — |

Grid MdAPE (verifikasi): shrinkage k=1→0,909; 2→0,904; 3→0,899; 5→0,888;
8→0,884; 12→0,884; **20→0,883**; 30→0,885. k-NN: k=5→0,953; 7→0,940;
9→0,945; 11→0,916; **15→0,904**.

**Kesimpulan bagian 1: SEMUA angka headline builder terverifikasi persis
(4 desimal). Target Aragon tetap TIDAK tercapai untuk Spearman (>0,45)
dan MdAPE (<0,70); cakupan LOLOS (0,68–0,72).**

Diagnostik (klaim builder di konteks tugas — diverifikasi dengan definisi
yang benar, yaitu baseline KOMBINASI 0,6 kategori + 0,4 ekosistem dengan
aturan n<3 → prior global, bukan mean kategori murni):

| Diagnostik | Verifikasi | Klaim builder |
|---|---|---|
| corr(logTVL, y) | −0,409 | −0,41 |
| LOO baseline kombinasi, Spearman | 0,037 | ~0,03 |
| In-sample baseline kombinasi, Spearman | 0,378 | +0,37 |
| LOO mean kategori murni (n<3→global), Spearman | 0,011 | — |
| LOO mean kategori murni (tanpa aturan n<3), Spearman | 0,114 | — |
| In-sample mean kategori murni, Spearman | 0,561 | — |

Catatan: angka 0,114/0,561 (mean kategori murni tanpa aturan n<3) BUKAN
yang diklaim builder — klaim ~0,03/+0,37 mengacu pada baseline kombinasi,
dan itu yang terverifikasi (0,037/0,378). Tidak ada selisih material.

## 2. Eksperimen varian (terbatas, tanpa mengubah model repo)

| Varian | Spearman | MdAPE | Cakupan | R² | s |
|---|---|---|---|---|---|
| Final (shrinkage k=20 + k-NN k=15) | 0,218 | 0,904 | 0,695 | −0,017 | 1,05 |
| (a) Linear logTVL-only (OLS y ~ logTVL) | **0,310** | **0,857** | 0,695 | **0,106** | 1,05 |
| (b) Shrinkage saja (tanpa residual k-NN) | −0,247 | 0,883 | 0,695 | −0,074 | 1,05 |
| (c) k-NN k=5 (shrinkage k=20) | 0,162 | 0,953 | 0,719 | −0,101 | 1,10 |

Bacaan (untuk parent, bukan keputusan): (a) linear logTVL-only mengalahkan
model final di SEMUA metrik (Spearman 0,310 vs 0,218; MdAPE 0,857 vs 0,904;
R² 0,106 vs −0,017) — konsisten dengan klaim builder (0,31 / 0,857).
(b) shrinkage saja persis sama dengan ablasi di `docs/bench.md`
(−0,247 / 0,883). (c) k=5 lebih buruk dari k=15 di Spearman dan MdAPE,
cakupan 0,719 sedikit di luar target atas. **Tidak ada perubahan kode model
yang dilakukan dari eksperimen ini.**

## 3. Fuzz + validasi board (board.json run 28 Nov 2026, sha256 1ed4050c…)

Validator independen `verify/validate-board.mjs` — cek: 300 baris, watchlist
40/40, rank 1..300 unik, implied bulat positif ≤1e14, monotonik tak-naik
menurut rank, tidak semua sama, semua slug ada di snapshot, nama non-empty,
farm steps 3–12 langkah @ 20–600 karakter setelah trim, tiap langkah
mengandung "Biaya: $", langkah terakhir audit ("Audit" + "Total biaya"),
plus cek spec §4.2 (pre-token rank 1–240, bertoken 241–300).

Hasil board asli: **LOLOS semua cek.** implied min $4.921.326,
maks $12.345.120.855, 300 nilai berbeda, 0 langkah di luar panjang,
0 langkah tanpa "Biaya: $", 0 langkah audit hilang, 0 pelanggaran lapis.

| Kasus fuzz | Perilaku validator | Verdict |
|---|---|---|
| (a) Acak urutan baris (Fisher-Yates, Mulberry32 seed 20261114) | Tetap LOLOS — isi valid, urutan array berubah; validator mengurutkan menurut rank (rank adalah klaim, bukan urutan array, sesuai RULES) | BENAR |
| (b) Ganti 1 slug watchlist (`steakhouse-financial` → `3f`) | GAGAL: coverage 39/40, "watchlist hilang: steakhouse-financial" | BENAR |
| (c) Potong 1 farm step jadi "Pendek." (7 karakter, baris `binance-cex`) | GAGAL: 1 langkah di luar 20–600 + 1 langkah tanpa "Biaya: $" | BENAR |
| (d) Duplikasi 1 rank (`aave-v3` rank diubah ke 1) | GAGAL: rank duplikat + rank 2 hilang | BENAR |

**Fuzz: 4/4 kasus berperilaku benar.**

## 4. Determinisme (2 run penuh, TANPA skip dossier)

| | Run A → `/tmp/radar2/det-a` | Run B → `/tmp/radar2/det-b` |
|---|---|---|
| Exit code | 0 | 0 |
| Wall time | 42,9 detik | 35,6 detik |
| Batas 120 detik | LOLOS | LOLOS |

`sha256sum` SEMUA file output (board.json, dossier.json, dashboard/*,
screenshots/*): **byte-identik** (`diff` kosong).
Hash: board.json `1ed4050c97608d0155e35d5c430ddc763c87ba42986370bb42e010fa8a1899b1`
(sama dengan klaim `docs/bench.md`); data.js
`350d2af2b59bd8400d99efeef8f265cf0c716e76fd0b220a09ed810550fa56da` (sama);
dossier.json `73918956a6dc5e422419f2176919b3f5bd7904505287b95f9c5e26e8376c6cf3`.

Ukuran: board.json 606.607 byte (≤8 MiB); dossier.json **784.380 byte
(≤1,5 MiB)**; sumber dashboard 63.999 byte (≤65.536; teks dossier 64.280
byte). `dossier.json` = hasil `buildDossier` yang dihitung ulang — byte-identik
(cek ulang di kedua direktori output).

Grep bersih: 0 kemunculan `http://`/`https://` di `dashboard/`; 0 `Math.random` /
`Date.now` / `new Date(` di `main.ts`, `lib/`, `dashboard/`; 0 `fetch(` /
`XMLHttpRequest` / `@import`.

Catatan waktu: satu run awal (sebelum perbaikan dossier) memakan 64,9 detik
wall — masih di bawah 120 detik, tapi variabilitas antar-run besar (35–65
detik); penyebabnya bukan CPU model (user time ~3,5 detik), kemungkinan
I/O/startup di VM ini. Tetap LOLOS dengan margin ≥55 detik.

### BUG NYATA yang ditemukan & diperbaiki (28 Nov 2026)

**`main.ts` tidak pernah bisa menulis `dossier.json`.** `buildDossier`
dari `vendor/makefun-board.ts` MENGEMBALIKAN byte dossier (Uint8Array,
diawali `{"cover":0,"images":[...]`) dan TIDAK menulis file apa pun —
sementara `main.ts` versi builder memanggilnya lalu langsung
`readFileSync(dossier.json)`, sehingga setiap run TANPA skip berakhir
`ENOENT` (exit 1) dan gate `dossier_matches` tidak pernah bisa lolos.
Perbaikan minimal di `main.ts`: tulis byte yang dikembalikan —
`writeFileSync(join(outDir, "dossier.json"), buildDossier(outDir, {…}))` —
lalu baca ukurannya. Setelah perbaikan, 2 run di atas exit 0 dan dossier
terbit + terverifikasi byte-identik dengan `buildDossier`. Vendor TIDAK
dibaca/diubah (hanya dipanggil); perbaikan hanya di `main.ts` + komentar
penjelas di sana.

## 5. Screenshot (3 buah, asli dari dashboard — Chrome sandbox CDP, 1440×900)

Diambil dari `out-shot2/dashboard` (build `MAKEFUN_SKIP_DOSSIER=1`,
dashboard hasil render `app.js`, bukan mockup), via file:// + CDP port 9222
(`--allow-file-access-from-files --remote-allow-origins=*`, policy WebGL
`~/workspace/.tmp/webgl-policy.txt`). Semua PNG 1440×900, ≤512 KiB.

| File | Ukuran | Isi / state |
|---|---|---|
| `screenshots/1-board.png` | 213.906 byte | t=0: KPI 5 kartu, watchlist ON (40 baris), sort Risk-Adjusted EV, tier $10k, Noble (#1 RAEV watchlist) pre-selected, waterfall + cost-vs-return + heading "Alur farm (7 langkah, 60 hari)" + langkah 1 |
| `screenshots/2-model.png` | 157.490 byte | Tab Model & Kalibrasi: 4 kartu metrik (Spearman 0,218 / MdAPE 0,904 / coverage 0,69 / k 20 / k-NN 15 / s 1,05), scatter 300 titik + band P15–P85 + garis FDV=TVL, multiple median 10 kategori, tabel ablasi 4 baris |
| `screenshots/3-filtered.png` | 167.220 byte | Filter Risk Curators + Ethereum + min Net EV $100 + watchlist ON → 4 baris; detail Armitage by Wintermute (7 langkah farm tampil) |

### QC visual (dibaca sendiri, zoom 100%)

- **1-board:** teks terbaca, tidak ada tumpang tindih; KPI, filter, tabel
  (10 baris, baris ke-10 terpotong sebagian karena tabel scroll — wajar),
  panel kanan lengkap sampai heading farm + langkah 1. Waterfall jujur:
  efek kategori/rantai mendekati nol untuk Noble (batang tipis) — data,
  bukan cacat render.
- **2-model:** scatter terbaca (300 titik, whisker tipis = band P15–P85,
  garis putus-putus FDV=TVL); baris titik abu-abu mendatar di bawah adalah
  60 baris bertoken yang implied-nya ter-cap ke nilai rank 240 lalu
  didedup $1 — artefak desain spec §4.3, bukan bug render. Tabel ablasi
  keempat baris terbaca (baris ke-4 di tepi bawah viewport, nilai
  0,214 / 0,899 / 0,70 terbaca penuh).
- **3-filtered:** filter aktif terbaca di bar; 4 baris hasil; detail
  Armitage lengkap (waterfall, cost vs return, farm langkah 1).
- Area kosong di bawah tabel shot 3 (hanya 4 baris hasil) adalah
  konsekuensi filter — bukan cacat.

### Cacat yang ditemukan & diperbaiki (dashboard)

1. **Panel kanan terpotong di bawah (v1):** farm steps tidak kelihatan di
   shot 1 & 3; tabel ablasi hanya heading di shot 2. Perbaikan
   (`dashboard/style.css` + `dashboard/app.js`): padding/margin KPI,
   header, filter, kartu, langkah farm diperketat; waterfall SVG 150→120;
   scatter 300→170; padding tabel ablasi 5→4px. Hasil: farm steps +
   tabel ablasi 4 baris kini masuk viewport 900px.
2. **Filter contoh spec tidak menghasilkan baris (data, bukan bug):**
   Lending/Restaking + Arbitrum/Base/Optimism = **0 baris** di board
   300 baris (dicek dari `board.json`: tidak ada baris Lending/Restaking
   dengan rantai utama L2; Lending+Optimism hanya 1 baris). Shot 3
   memakai Risk Curators + Ethereum + min Net EV $100 (watchlist ON,
   4 baris) — kombinasi multi-kriteria yang benar-benar menghasilkan
   hasil + baris pertama (Armitage) punya 7 langkah farm lengkap di
   `topFarm`. Dashboard juga tidak punya filter biaya, jadi kriteria
   ketiga = min Net EV (bukan "biaya <$25").

### Uji klik Capital Tier Toggle (CDP, browser asli)

Protokol yang sama (Noble, terpilih) — Net Farm EV di panel detail:
**$10k: $7.036,05 → $50k: $35.186,46 → $1k: $702,21 → kembali $10k:
$7.036,05.** Cap. Efficiency: 125,95x → 128,83x → 211,13x → 125,95x.
**Toggle BERFUNGSI** (angka berubah per tier, kembali sama di $10k).
Catatan: Net EV baris pertama tabel di tier $1k berbeda dari panel detail
($1.321,97 vs $702,21) karena sort Risk-Adjusted EV mengurutkan ulang
baris pertama saat tier berubah — perilaku sort yang benar, bukan bug.

## 6. File yang ditulis / diubah fase ini

Ditulis baru:
- `docs/bench-verify.md` (dokumen ini)
- `verify/bench-independent.mjs` — bench + varian + diagnostik
- `verify/validate-board.mjs` — validator board + fuzz
- `verify/shot.py` — driver screenshot CDP + uji tier
- `verify/shot-summary.json` — ringkasan state screenshot terakhir
- `screenshots/1-board.png`, `screenshots/2-model.png`, `screenshots/3-filtered.png`

Diubah (perbaikan kecil, tercatat):
- `main.ts` — perbaikan bug dossier (tulis byte `buildDossier`, §4)
- `dashboard/style.css`, `dashboard/app.js` — pemadatan layout agar
  farm steps + tabel ablasi masuk viewport 1440×900 (§5)

Tidak diubah: kode model (`lib/`), `docs/spec.md`, `docs/design.md`.
`docs/bench.md` ditulis ulang OTOMATIS oleh `main.ts` tiap run (angka
dossier/hash sudah mutakhir: dossier 784.380 byte, sha256
73918956a6dc5e42…); bagian "QC screenshot" di `bench.md` masih memakai
teks placeholder dari template `bench-reporter.ts` karena file itu
ditulis ulang tiap run — catatan QC lengkap ada di dokumen ini (§5).
