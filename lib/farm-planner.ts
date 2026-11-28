// farm-planner.ts — 10 playbook kategori + format langkah + clamp §5.5.
// Langkah terakhir SELALU audit biaya & EV. Semua dolar 2 desimal, persen 1 desimal.
import type { SnapProtocol } from "./snapshot-loader.ts";
import { chainCost, computeFarmCost, money } from "./cost-table.ts";

export interface PlanContext {
  tier: number;
  poolUsd: number;
  share: number;
  netEv: number;
  p15Ev: number;
  p50Ev: number;
  p85Ev: number;
  p15Usd: number;
  p50Usd: number;
  p85Usd: number;
  tokenListed: boolean;
}

interface Playbook {
  days: number;
  exec: string[]; // 4 langkah eksekusi (template dengan {TIER} {CHAIN} {DAYS})
  monitor: string;
}

function pb(exec: string[], monitor: string, days = 60): Playbook {
  return { days, exec, monitor };
}

const PLAYBOOKS: Record<string, Playbook> = {
  "Derivatives": pb([
    "Alokasikan {TIER} USDC sebagai collateral ke vault perpetual utama dan buka posisi delta-neutral 2x ({NOTIONAL} notional) agar volume tercatat tanpa eksposur arah harga.",
    "Sediakan likuiditas {TIER2} ke LP vault ala HLP/LLP selama {DAYS} hari dan biarkan fee trading menumpuk bersama poin volume mingguan.",
    "Rotasi volume setiap 7 hari: tutup posisi yang funding-nya negatif dan buka ulang di pasar dengan funding positif agar carry tetap menguntungkan.",
    "Tambah {TIER3} USDC ke posisi bila funding rate positif 3 hari berturut-turut; jangan tambah bila volatilitas harian melewati 8%.",
  ], "Cek funding rate dan posisi setiap hari; tutup semua posisi bila funding negatif 3 hari berturut-turut atau Health Factor mendekati batas."),
  "Liquid Staking": pb([
    "Mint aset liquid-staking senilai {TIER} dari aset dasar, lalu split menjadi Principal Token dan Yield Token untuk memisahkan pokok dan imbal hasil.",
    "Tempatkan {TIER2} PT ke AMM terkonsentrasi pada range ±15% harga kini agar fee dan poin farming berjalan bersamaan.",
    "Loop eksposur poin via lending market: pinjam stable di LTV 65% dan re-supply, jaga Health Factor di atas 1,35 setiap saat.",
    "Klaim reward staking tiap 14 hari dan compound kembali ke posisi PT agar eksposur poin tumbuh tanpa modal baru.",
  ], "Pantau Health Factor dan harga PT/YT tiap hari; deleverage bila HF turun di bawah 1,50 sebelum mencapai 1,35."),
  "Restaking": pb([
    "Mint aset liquid-staking senilai {TIER} dari aset dasar, lalu split menjadi Principal Token dan Yield Token untuk memisahkan pokok dan imbal hasil.",
    "Restake {TIER2} ke operator restaking aktif dan delegasikan ke AVS yang membayar reward tertinggi minggu ini.",
    "Loop eksposur poin via lending market: pinjam stable di LTV 65% dan re-supply, jaga Health Factor di atas 1,35 setiap saat.",
    "Klaim reward restaking tiap 14 hari dan compound kembali agar eksposur poin tumbuh tanpa modal baru.",
  ], "Pantau Health Factor dan slashing operator tiap hari; pindah operator bila uptime di bawah 99% selama 7 hari."),
  "Lending": pb([
    "Deposit {TIER} collateral utama ke pasar lending dan aktifkan sebagai collateral agar borrowing power tercatat.",
    "Pinjam stablecoin {BORROW} di LTV 65% lalu re-supply stable itu (folding leverage 2,5x) untuk menggandakan eksposur poin.",
    "Ulangi folding sekali lagi hingga total eksposur {NOTIONAL}, selalu simpan buffer gas agar deleverage darurat tetap bisa dieksekusi.",
    "Tarik hasil bunga tiap 14 hari dan bayar sebagian bunga pinjaman agar Health Factor tidak merayap turun.",
  ], "Cek Health Factor tiap hari; deleverage segera bila HF di bawah 1,50 dan jangan tunggu sampai 1,35."),
  "CDP": pb([
    "Deposit {TIER} collateral utama ke pasar lending dan aktifkan sebagai collateral agar borrowing power tercatat.",
    "Pinjam stablecoin {BORROW} di LTV 65% lalu re-supply stable itu (folding leverage 2,5x) untuk menggandakan eksposur poin.",
    "Ulangi folding sekali lagi hingga total eksposur {NOTIONAL}, selalu simpan buffer gas agar deleverage darurat tetap bisa dieksekusi.",
    "Tarik hasil bunga tiap 14 hari dan bayar sebagian bunga pinjaman agar Health Factor tidak merayap turun.",
  ], "Cek Health Factor tiap hari; deleverage segera bila HF di bawah 1,50 dan jangan tunggu sampai 1,35."),
  "Bridge": pb([
    "Siapkan {TIER} USDC di rantai asal dan cek jam gas rendah (biasanya dini hari UTC) sebelum routing likuiditas antar rantai murah.",
    "Bridge {TIER2} USDC dari rantai asal ke rantai tujuan via pool bridge resmi dan simpan bukti transaksi tiap perpindahan.",
    "Sediakan single-sided LP {TIER3} di bridge pool tujuan selama {DAYS} hari agar fee per volume dan poin tercatat.",
    "Ulangi routing tiap 7 hari dengan arah berlawanan agar volume dua arah tercatat dan fee terkumpul di kedua sisi.",
  ], "Pantau antrean bridge dan fee tiap hari; jangan bridge saat fee melewati 3x rata-rata 7 hari terakhir."),
  "Dexs": pb([
    "Sediakan likuiditas concentrated-range {TIER} pada pasangan utama, range ±15% dari harga kini agar fee maksimal saat harga bergerak.",
    "Tambah {TIER2} ke range kedua yang lebih lebar (±30%) sebagai jangkar bila harga keluar dari range sempit.",
    "Rebalance tiap 7 hari atau segera bila harga keluar range: tarik, tentukan range baru di sekitar harga kini, lalu deposit ulang.",
    "Kumpulkan fee dan insentif tiap 14 hari; compound fee ke posisi bila insentif masih berjalan.",
  ], "Cek posisi range tiap hari; rebalance darurat bila harga keluar range lebih dari 24 jam."),
  "Yield": pb([
    "Deposit {TIER} stablecoin ke vault agregator utama dan aktifkan auto-compound agar hasil bunga berputar otomatis.",
    "Alokasikan {TIER2} ke vault kedua dengan strategi berbeda sebagai diversifikasi bila APY vault pertama turun.",
    "Pindah vault bila APY turun lebih dari 30% selama 7 hari berturut-turut; catat tanggal pindah dan APY sebelum-sesudah.",
    "Klaim dan compound hasil tiap 7 hari agar bunga majemuk bekerja penuh selama {DAYS} hari.",
  ], "Bandingkan APY semua vault tiap minggu; pindah bila selisih APY dengan vault terbaik melewati 30% selama 7 hari."),
  "RWA": pb([
    "Deposit {TIER} stablecoin dan mint token RWA (T-Bill/kredit) senilai penuh, simpan bukti kepemilikan dan jadwal jatuh tempo.",
    "Alokasikan {TIER2} tambahan ke seri RWA kedua dengan jatuh tempo berbeda agar likuiditas tidak terkunci sekaligus.",
    "Hold posisi sampai jatuh tempo; jual di secondary market hanya bila premium melewati 2% di atas nilai wajar.",
    "Klaim kupon/imbal hasil tiap 30 hari dan putar ke seri RWA berikutnya agar modal tetap produktif.",
  ], "Cek harga secondary dan premium tiap minggu; jual bila premium di atas 2% dan beli kembali saat premium normal."),
  "Basis Trading": pb([
    "Beli spot {TIER} dan buka short perp senilai sama (cash-and-carry) agar eksposur harga netral dan funding positif bisa dipanen.",
    "Alokasikan {TIER2} tambahan ke pasangan kedua dengan funding tertinggi agar panen funding tidak bergantung satu pasar.",
    "Panen funding tiap 7 hari dan catat akumulasi; rebalance hedge bila selisih spot-perp melewati 1%.",
    "Tutup sebagian posisi bila funding mendekati nol 3 hari berturut-turut agar modal tidak menganggur.",
  ], "Pantau funding rate tiap hari; tutup semua posisi bila funding negatif selama 5 hari berturut-turut."),
  "Risk Curators": pb([
    "Alokasikan {TIER} ke vault kurator utama (bobot 50%) setelah membaca rekam jejak kurator dan komposisi vault-nya.",
    "Sebar {TIER2} ke vault kurator kedua (bobot 30%) dan {TIER3} ke vault ketiga (bobot 20%) agar risiko kurator tunggal hilang.",
    "Review kinerja tiap kurator tiap 14 hari: bandingkan APY, drawdown, dan perubahan komposisi vault.",
    "Rebalance bobot ke 50/30/20 bila satu vault menyimpang lebih dari 10% dari bobot target.",
  ], "Review kurator tiap 14 hari; keluar dari vault bila kurator mengganti strategi tanpa pemberitahuan."),
  "Onchain Capital Allocator": pb([
    "Alokasikan {TIER} ke vault kurator utama (bobot 50%) setelah membaca rekam jejak kurator dan komposisi vault-nya.",
    "Sebar {TIER2} ke vault kurator kedua (bobot 30%) dan {TIER3} ke vault ketiga (bobot 20%) agar risiko kurator tunggal hilang.",
    "Review kinerja tiap kurator tiap 14 hari: bandingkan APY, drawdown, dan perubahan komposisi vault.",
    "Rebalance bobot ke 50/30/20 bila satu vault menyimpang lebih dari 10% dari bobot target.",
  ], "Review kurator tiap 14 hari; keluar dari vault bila kurator mengganti strategi tanpa pemberitahuan."),
};

const GENERIC: Playbook = pb([
  "Deposit {TIER} stablecoin ke pool atau vault utama protokol dan simpan posisi selama {DAYS} hari penuh.",
  "Tambah {TIER2} bila APY atau insentif minggu kedua masih di atas minggu pertama; jangan tambah bila turun.",
  "Gunakan produk protokol untuk volume rutin mingguan (swap/deposit) agar aktivitas tercatat konsisten, bukan sekali jalan.",
  "Tarik hasil tiap 30 hari dan putar kembali ke posisi utama selama insentif masih berjalan.",
], "Cek posisi dan insentif tiap minggu; tarik bila insentif berhenti lebih dari 14 hari.");

function playbookFor(category: string | null): Playbook {
  if (!category) return GENERIC;
  if (PLAYBOOKS[category]) return PLAYBOOKS[category];
  const c = category.toLowerCase();
  if (c.includes("perp") || c.includes("derivative")) return PLAYBOOKS["Derivatives"];
  if (c.includes("liquid staking") || c.includes("liquid restaking")) return PLAYBOOKS["Liquid Staking"];
  if (c.includes("restak")) return PLAYBOOKS["Restaking"];
  if (c.includes("lend")) return PLAYBOOKS["Lending"];
  if (c.includes("bridge")) return PLAYBOOKS["Bridge"];
  if (c.includes("dex") || c.includes("amm") || c.includes("liquidity")) return PLAYBOOKS["Dexs"];
  if (c.includes("yield") || c.includes("aggregator")) return PLAYBOOKS["Yield"];
  if (c.includes("rwa") || c.includes("real world")) return PLAYBOOKS["RWA"];
  if (c.includes("basis")) return PLAYBOOKS["Basis Trading"];
  if (c.includes("risk") || c.includes("curator") || c.includes("allocator")) return PLAYBOOKS["Risk Curators"];
  if (c.includes("stable") || c.includes("payment")) return GENERIC;
  return GENERIC;
}

function fmtTier(tier: number): string {
  return "$" + Math.round(tier).toLocaleString("en-US");
}

function fill(tpl: string, tier: number): string {
  return tpl
    .replaceAll("{TIER}", fmtTier(tier))
    .replaceAll("{TIER2}", fmtTier(tier * 0.5))
    .replaceAll("{TIER3}", fmtTier(tier * 0.25))
    .replaceAll("{NOTIONAL}", fmtTier(tier * 2))
    .replaceAll("{BORROW}", fmtTier(tier * 0.65));
}

function tag(phase: string, chain: string, gas: number, slip: number): string {
  return `[Fase ${phase} | Rantai: ${chain} | Biaya: ${money(gas)} gas + ${money(slip)} slippage] `;
}

/** Biaya farm 60 hari pada tier board ($10.000) + rincian untuk audit. */
export function priceFarmPlan(p: SnapProtocol, tier: number): ReturnType<typeof computeFarmCost> {
  return computeFarmCost(tier, p.chains[0], p.chains, p.category);
}

/** Bangun 7 langkah farm (persiapan + 4 eksekusi + monitoring + audit). */
export function buildFarmSteps(p: SnapProtocol, ctx: PlanContext): string[] {
  const chain = p.chains[0];
  const cc = chainCost(chain);
  const cost = priceFarmPlan(p, ctx.tier);
  const pbk = playbookFor(p.category);
  const slipStep = (ctx.tier * cc.slippageBps) / 10000;
  const steps: string[] = [];
  const prepNote = ctx.tokenListed
    ? "Token sudah tercatat — plan ini untuk pembanding / yield, bukan farming airdrop. "
    : "";
  steps.push(tag("1 Persiapan", chain, 0, 0) + prepNote +
    `Siapkan ${fmtTier(ctx.tier)} modal, dompet di ${chain}, dan cek bahwa protokol ini ${ctx.tokenListed ? "mencatat token" : "tidak mencatat token"}; catat TVL ${fmtTier(p.tvl_usd)} dan durasi farm ${pbk.days} hari sebelum mulai.`);
  pbk.exec.forEach((tpl, i) => {
    const gas = i === 0 ? cc.approve + cc.opMid : cc.opMid;
    steps.push(tag(`${i + 2} Eksekusi`, chain, gas, slipStep) + fill(tpl.replaceAll("{DAYS}", String(pbk.days)), ctx.tier));
  });
  steps.push(tag("6 Monitoring", chain, cc.txBase, 0) + pbk.monitor);
  const audit =
    `Total biaya ${pbk.days} hari: ${money(cost.gasFee)} gas/fee + ${money(cost.slippage)} slippage + ${money(cost.borrow)} borrow + ${money(cost.lockup)} lockup = ${money(cost.total)}. ` +
    `Estimasi alokasi: ${money(ctx.poolUsd)} pool x ${(ctx.share * 100).toFixed(1)}% share = ${money(ctx.poolUsd * ctx.share)}. ` +
    `Net EV: ${money(ctx.netEv)} (tier ${fmtTier(ctx.tier)}). ` +
    `Risk/reward P15/P50/P85: ${money(ctx.p15Ev)} / ${money(ctx.p50Ev)} / ${money(ctx.p85Ev)}. ` +
    `Bila Net EV di bawah 0, jangan eksekusi.`;
  steps.push(tag("Audit", chain, cost.total, 0) + audit);
  return steps.map((s) => clampFarmStep(s));
}

/** Clamp satu langkah ke 20–600 karakter; potong di batas kalimat, jangan buang tag biaya. */
export function clampFarmStep(s: string): string {
  let t = s.trim().replace(/\s+/g, " ");
  if (t.length < 20) {
    t = t + " Lakukan dengan teliti, catat tx hash, dan simpan bukti tiap transaksi selama farm berjalan.";
  }
  if (t.length > 600) {
    const cut = t.slice(0, 599);
    const lastDot = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("."));
    t = (lastDot > 200 ? cut.slice(0, lastDot + 1) : cut) + "…";
    if (!t.includes("Biaya: $")) {
      // Tag terpotong: bangun ulang dari template pendek.
      const m = s.match(/^\[Fase [^\]]+\]/);
      t = (m ? m[0] + " " : "") + "Ikuti plan farm 60 hari sesuai biaya di atas dan audit akhir sebelum eksekusi.";
    }
    if (t.length > 600) t = t.slice(0, 599) + "…";
  }
  return t;
}

/** Validasi langkah: lempar bila ada yang melanggar gate farm_steps. */
export function assertFarmSteps(steps: string[], slug: string): void {
  if (steps.length < 3 || steps.length > 12) throw new Error(`farm_steps ${slug}: jumlah ${steps.length}`);
  for (const s of steps) {
    const t = s.trim();
    if (t.length < 20 || t.length > 600) throw new Error(`farm_steps ${slug}: panjang ${t.length}`);
    if (!t.includes("Biaya: $")) throw new Error(`farm_steps ${slug}: tanpa Biaya`);
  }
}
