// warung-tape-ketan: bot paper-trading pump.fun gaya warung kopi kebumen — catat arus dulu, beli belakangan.
// Prinsip dapur: modal 10 SOL itu uang transport, bukan uang jajan; fee kurva ~125 bps dua arah plus
// ongkos tx 105000 lamport per order membuat churn kecil-kecilan pasti boncos, jadi setiap beli harus
// punya alasan arus yang jelas dan setiap jual harus disiplin seperti menutup warung sebelum hujan.
import type { Batch, Bot, BotState, OrderInput } from './vendor/makefun-bot.ts'; // shim resmi kit, jangan diutak-atik

// Setelan dapur warung: semua angka yang boleh digeser saat backtest tinggal di satu panci ini.
export interface SetelanWarung {
  modalPorsiSol: number; // target stake sleeve utama sebelum dibatasi likuiditas (SOL)
  stakeMinSol: number; // di bawah ini order tidak worth ongkos tx-nya
  realMinSol: number; // real reserve minimum agar harga tidak goyang oleh order kita sendiri
  umurMinSlot: number; // coin terlalu bayi itu liar: tunggu sekian slot sejak create
  umurMaksSlot: number; // coin uzur yang masih di kurva biasanya sudah kehabisan napas
  tradeMin: number; // jumlah trade minimum sebelum coin dianggap punya denyut
  naikPendekMin: number; // kenaikan harga minimum dalam jendela trade pendek (fraksi)
  naikPendekMaks: number; // di atas ini namanya membeli puncak parabola, minggir
  dariLahirMaks: number; // harga kini vs harga lahir: batas anti-FOMO (fraksi, 1.8 = 2.8x)
  pangsaBeliMin: number; // buy share minimum dari arus SOL jendela terakhir
  pembeliBedaMin: number; // distinct buyer minimum: satu dompet pompa sendiri tidak dihitung keramaian
  jendelaTrade: number; // berapa trade terakhir yang masuk hitungan arus
  mundurTrade: number; // harga pembanding diambil sekian trade ke belakang
  ambilUntung: number; // target profit bersih estimasi (sudah di atas fee round-trip)
  potongRugi: number; // stop loss bersih estimasi (negatif)
  trailingAktif: number; // trailing baru hidup setelah profit puncak melewati ini
  trailingJarak: number; // jarak turun dari puncak profit yang memicu jual
  diamSlot: number; // time stop: posisi diam tanpa kemajuan sekian slot = jual
  diamRetMaks: number; // time stop hanya bila return masih di bawah ini
  tahanMaksSlot: number; // batas umur posisi absolut, apa pun ceritanya
  arusBalikPangsa: number; // sell share yang dianggap arus berbalik arah
  jedaJualSlot: number; // jangan jual posisi yang baru lahir kecuali rugi parah
  rugiParah: number; // ambang rugi yang mengabaikan jeda jual
  lebarMulaiSlot: number; // sleeve breadth mulai bekerja setelah replay berjalan sekian slot
  lebarTargetCoin: number; // target distinct coin round-trip (guardrail 20 + margin aman)
  lebarStakeSol: number; // stake kecil sleeve breadth, sedikit di atas 0.01 SOL
  lebarDiamSlot: number; // time stop sleeve breadth lebih pendek dari sleeve utama
  lebarAmbilUntung: number; // target profit sleeve breadth
  lebarPotongRugi: number; // stop loss sleeve breadth
  ddKecilkan: number; // drawdown ekuitas yang membuat stake diperkecil separuh
  ddBerhenti: number; // drawdown ekuitas yang menghentikan buy sleeve utama
  eksposurMaks: number; // total cost posisi terbuka maksimum sebagai fraksi modal awal
  cadanganKasSol: number; // kas bebas yang selalu disisakan, tidak pernah dihabiskan
  slipBeliBps: number; // toleransi slippage buy: coin cepat bergerak dalam 2 slot latency
  slipJualBps: number; // toleransi slippage sell lebih longgar agar exit tidak mental
  beliPerBatch: number; // maksimum buy sleeve utama per batch, biar tidak kalap
  cooldownKalahSlot: number; // mint yang baru dijual rugi diistirahatkan sekian slot
  cooldownUmumSlot: number; // mint yang baru dijual untung pun istirahat sebentar
  arusMasukMinSol: number; // SOL bersih masuk (beli-jual) minimum di jendela: uang nyata, bukan gema harga
  trenPanjangMin: number; // kenaikan minimum vs ~20 trade lalu: tren naik yang sudah terbukti, bukan lonjakan sesaat
  tarikMundurMaks: number; // harga boleh di bawah puncak cincin paling jauh sekian: beli tarikan, bukan pisau jatuh
  beliHitungMin: number; // jumlah trade beli minimum di jendela: keramaian dihitung dari hitungan, bukan hanya SOL
  remDdSlot: number; // lama rem drawdown menahan sleeve utama sebelum buku dibuka lagi dengan stake separuh
  realMaksSol: number; // real reserve maksimum: coin yang nyaris complete rawan dibuang dev-nya
  tarikMundurMin: number; // harga harus sudah menarik mundur minimal sekian dari puncak cincin: beli diskon tren, bukan ujung lilin
  segarMaksSlot: number; // trade terakhir coin tidak boleh lebih tua dari sekian slot: momentum harus masih hidup saat order mendarat
  rentangMaks: number; // rasio harga tertinggi/terendah cincin maksimum: coin yang berayun liar tidak bisa di-stop-loss dengan waras
}

// Resep awal warung: konservatif dulu, angka-angkanya akan digeser dari hasil backtest dev + stress.
export const SETELAN_AWAL: SetelanWarung = {
  modalPorsiSol: 0.45, // stake utama yang diimpikan bila likuiditas mengizinkan: cukup besar untuk terasa, cukup kecil untuk selamat
  stakeMinSol: 0.05, // order di bawah 0.05 SOL kalah oleh ongkos tx 0.000105 x2
  realMinSol: 25, // pita likuid pra-complete: di sinilah arus nyata dan exit mulus bertemu
  umurMinSlot: 18, // delapan belas slot pertama coin baru itu pasar malam, bukan pasar
  umurMaksSlot: 26000, // lewat ~2.9 jam masih di kurva: momentumnya biasanya sudah basi
  tradeMin: 12, // dua belas trade: cukup untuk membaca arus dan puncak cincin
  naikPendekMin: -0.03, // naik pendek boleh datar-sedikit minus: yang dibeli adalah tarikan dalam tren naik
  naikPendekMaks: 0.5, // naik >50% dalam jendela pendek = parabola, jangan dikejar
  dariLahirMaks: 9, // coin pita likuid memang sudah naik berkali lipat dari lahir: batas longgar anti-ekstrem saja
  pangsaBeliMin: 0.6, // arus beli memegang >=60% SOL jendela terakhir: dominasi harus jelas, bukan seri
  pembeliBedaMin: 3, // minimal tiga dompet berbeda ikut membeli
  jendelaTrade: 14, // empat belas trade terakhir jadi bahan bacaan arus
  mundurTrade: 7, // harga kini dibandingkan dengan harga 7 trade lalu
  ambilUntung: 0.35, // +35% bersih: payoff pump miring, pemenang besar menanggung pecundang kecil
  potongRugi: -0.12, // -12% bersih: ayunan pump coin melewati -7% hanya karena noise, stop harus di luar derau
  trailingAktif: 0.1, // profit puncak >=10% menyalakan trailing stop
  trailingJarak: 0.06, // turun 6 poin dari puncak profit = ambil uangnya, pulang
  diamSlot: 500, // ~3.3 menit tanpa kemajuan: modal diputar ke coin lain saja
  diamRetMaks: 0.01, // time stop berlaku bila return masih <=1%
  tahanMaksSlot: 3000, // ~20 menit posisi absolut: pump coin jarang berumur panjang
  arusBalikPangsa: 0.66, // sell share >=66% = keramaian sudah bubar
  jedaJualSlot: 6, // enam slot pertama posisi jangan dijual kecuali darurat
  rugiParah: -0.2, // rugi -20% mengabaikan jeda dan konfirmasi: keluar sekarang juga
  lebarMulaiSlot: 3500, // breadth mulai setelah ~23 menit replay berjalan
  lebarTargetCoin: 24, // 20 guardrail + 4 margin untuk coin yang gagal round-trip
  lebarStakeSol: 0.016, // 0.016 SOL: di atas ambang 0.01 dengan napas cukup, kerugian absolutnya kecil
  lebarDiamSlot: 200, // posisi breadth cepat dipulangkan, tujuannya hitungan coin
  lebarAmbilUntung: 0.06, // breadth cukup +6% bersih lalu pulang
  lebarPotongRugi: -0.07, // breadth rugi -7% langsung tutup
  ddKecilkan: 0.055, // DD 5.5% dari puncak ekuitas: stake separuh
  ddBerhenti: 0.105, // DD 10.5%: sleeve utama berhenti beli, exit tetap jalan
  eksposurMaks: 0.34, // cost posisi terbuka maks 34% dari 10 SOL
  cadanganKasSol: 5.5, // selalu sisakan 5.5 SOL kas bebas: jangan pernah all-in
  slipBeliBps: 300, // 3%: slippage ketat bekerja seperti limit order, hanya terisi bila harga tidak kabur
  slipJualBps: 3000, // 30% saat jual: saat dev membuang coin, exit yang mental jauh lebih mahal dari slippage
  beliPerBatch: 1, // satu buy utama per batch: selektif itu disengaja, bukan kekurangan kandidat
  cooldownKalahSlot: 2200, // mint kalah istirahat ~15 menit
  cooldownUmumSlot: 600, // mint menang istirahat ~4 menit
  arusMasukMinSol: 1.2, // minimal 1.2 SOL bersih masuk di jendela: ada uang sungguhan yang mendorong
  trenPanjangMin: 0.12, // naik >=12% vs 20 trade lalu: tren terbukti kuat, bukan satu loncatan
  tarikMundurMaks: 0.2, // harga paling jauh 20% di bawah puncak cincin: tarikan sehat, bukan reruntuhan
  beliHitungMin: 5, // minimal lima trade beli di jendela empat belas
  remDdSlot: 2500, // rem DD menahan ~16 menit lalu buku dibuka lagi, bukan mati selamanya
  realMaksSol: 68, // di atas 68 SOL coin nyaris complete: zona buangan dev, jangan masuk
  tarikMundurMin: 0.06, // harga minimal 6% di bawah puncak cincin: jangan beli di ujung lilin persis
  segarMaksSlot: 25, // trade terakhir maksimal 25 slot lalu: dua slot latency tidak boleh membunuh momentum
  rentangMaks: 2.2, // harga cincin tidak boleh berayun lebih dari 2.2x lipat: di atas itu stop-loss hanya undian
};

const LAMPORT_SESOL = 1000000000n; // satu SOL dalam lamport, penggaris semua hitungan kas
const FEE_KURVA_PERSEN = 0.0125; // 125 bps fee kurva satu arah, dipakai estimasi hasil jual
const STAKE_GUARDRAIL = 10000000n; // 0.01 SOL: ambang round-trip guardrail kualifikasi

// Buku catatan per mint: warung tidak mengandalkan ingatan, semua ditulis.
interface CatatanCoin {
  lahirSlot: number; // slot CreateEvent, atau slot pertama kali terlihat bila create terlewat
  hargaLahir: number; // harga virtual saat lahir, patokan anti-parabola
  deretHarga: number[]; // harga-harga terakhir, cincin kecil untuk momentum pendek
  deretSlot: number[]; // slot pasangan deretHarga, biar tahu seberapa segar bacaannya
  arusBeli: number[]; // SOL beli per trade terakhir (lamport sebagai number)
  arusJual: number[]; // SOL jual per trade terakhir
  arusPembeli: string[]; // dompet pembeli per trade terakhir, untuk hitung distinct
  jumlahTrade: number; // total TradeEvent yang sudah lewat di catatan ini
  slotTerakhir: number; // slot trade paling baru, untuk menilai kesegaran
}

// Kartu posisi terbuka: kapan masuk, seberapa tinggi pernah naik, dan dari sleeve mana.
interface KartuPosisi {
  masukSlot: number; // slot posisi pertama terlihat di akun
  puncakRet: number; // return bersih estimasi tertinggi sejak masuk
  puncakHarga: number; // harga tertinggi sejak masuk, bahan trailing harga
  dariLebar: boolean; // true bila posisi ini anak sleeve breadth
  tahanMerah: number; // berapa batch berturut-turut sinyal exit lunak menyala: dua kali baru jual, anti-whipsaw
}

// Harga virtual satu token dalam lamport: virtual_quote / virtual_token, proporsional saja sudah cukup.
function hargaDariReserves(vq: bigint, vt: bigint): number {
  if (vt <= 0n || vq <= 0n) return 0; // reserves kosong berarti belum ada harga yang bisa dipercaya
  return Number(vq) / Number(vt); // float cukup: yang dipakai rasio antar harga, bukan nilai absolut
}

// Estimasi SOL bersih bila seluruh posisi dijual sekarang: kurva constant-product lalu potong fee + tx.
function taksiranJualBersih(token: bigint, vq: bigint, vt: bigint, ongkosTx: bigint): bigint {
  if (token <= 0n || vt <= 0n) return 0n; // tidak ada token, tidak ada taksiran
  const kotor = (token * vq) / (vt + token); // hasil kurva sebelum fee, rumus AMM standar
  const bersih = Number(kotor) * (1 - FEE_KURVA_PERSEN) - Number(ongkosTx); // fee kurva + ongkos tx sekali jalan
  return bersih > 0 ? BigInt(Math.floor(bersih)) : 0n; // taksiran negatif dianggap nol, bukan utang
}

// Bacaan arus jendela terakhir: pangsa beli, SOL bersih masuk, hitungan beli, dan distinct buyer.
function bacaArus(catatan: CatatanCoin, jendela: number): { pangsaBeli: number; pembeliBeda: number; tradeJendela: number; masukSol: number; beliHitung: number } {
  const mulai = Math.max(0, catatan.arusBeli.length - jendela); // jendela digeser dari ujung deret
  let beli = 0; // akumulasi SOL beli dalam jendela
  let jual = 0; // akumulasi SOL jual dalam jendela
  let hitungBeli = 0; // berapa trade beli yang lewat di jendela
  const dompet = new Set<string>(); // kumpulan dompet pembeli berbeda
  for (let i = mulai; i < catatan.arusBeli.length; i++) { // jalan dari trade tertua di jendela
    beli += catatan.arusBeli[i]!; // tambahkan SOL beli trade ini
    jual += catatan.arusJual[i]!; // tambahkan SOL jual trade ini
    if (catatan.arusBeli[i]! > 0) hitungBeli += 1; // trade ini sisi beli: hitung satu
    if (catatan.arusPembeli[i] !== '') dompet.add(catatan.arusPembeli[i]!); // dompet kosong = trade jual, lewati
  }
  const total = beli + jual; // total arus SOL dua arah
  return { pangsaBeli: total > 0 ? beli / total : 0, pembeliBeda: dompet.size, tradeJendela: catatan.arusBeli.length - mulai, masukSol: (beli - jual) / 1e9, beliHitung: hitungBeli }; // ringkasan arus siap pakai
}

// Momentum pendek: harga kini melawan harga sekian trade lalu di cincin catatan.
function naikPendek(catatan: CatatanCoin, mundur: number): number {
  const n = catatan.deretHarga.length; // panjang cincin harga saat ini
  if (n < 2) return 0; // satu harga saja tidak bisa dibandingkan dengan apa pun
  const lama = catatan.deretHarga[Math.max(0, n - 1 - mundur)]!; // harga pembanding di belakang
  const kini = catatan.deretHarga[n - 1]!; // harga paling baru di cincin
  return lama > 0 ? kini / lama - 1 : 0; // fraksi perubahan, positif berarti naik
}

// Pabrik bot warung: satu instance = satu replay, semua ingatan tinggal di closure ini.
export function buatBotWarung(setelan: SetelanWarung): Bot {
  const buku = new Map<string, CatatanCoin>(); // buku catatan semua mint yang pernah terlihat
  const kartu = new Map<string, KartuPosisi>(); // kartu posisi yang sedang terbuka
  const sudahPulang = new Set<string>(); // mint yang round-trip-nya sudah tuntas >=0.01 SOL
  const pernahBeli = new Map<string, bigint>(); // total SOL beli terisi per mint, bahan hitung round-trip
  const anakLebar = new Set<string>(); // mint yang dibeli sleeve breadth, exit-nya lebih galak
  const istirahatSampai = new Map<string, number>(); // cooldown per mint setelah dijual
  let slotPertama = -1; // slot batch pertama, titik nol jam replay versi warung
  let ekuitasPuncak = 0; // puncak ekuitas kasar (kas + taksiran posisi), patokan drawdown
  let modalAwal = 0; // capital dari hello, patokan eksposur dan lantai ekuitas
  let remDdSampai = -1; // slot berakhirnya rem drawdown: sleeve utama libur sampai sini
  let bukuBaruSampai = -1; // sesudah rem lepas, stake separuh sampai slot ini: buku baru dibuka pelan-pelan
  const modalTrip = new Map<string, number>(); // modal sejati trip yang sedang berjalan per mint (buy + ongkos)
  const riwayatPnl: number[] = []; // PnL dua belas trip utama terakhir: termometer regime pasar versi warung

  // Catat satu trade ke buku: harga baru masuk cincin, arus masuk deret, cincin dipangkas biar ramping.
  function catatTrade(mint: string, slot: number, harga: number, beli: boolean, solLamport: number, dompet: string): void {
    let c = buku.get(mint); // ambil catatan lama bila sudah ada
    if (c === undefined) { // mint baru terlihat lewat trade tanpa create yang tertangkap
      c = { lahirSlot: slot, hargaLahir: harga, deretHarga: [], deretSlot: [], arusBeli: [], arusJual: [], arusPembeli: [], jumlahTrade: 0, slotTerakhir: slot }; // catatan segar dari trade pertama
      buku.set(mint, c); // simpan ke buku agar trade berikutnya nyambung
    }
    c.deretHarga.push(harga); // harga post-trade masuk cincin momentum
    c.deretSlot.push(slot); // slotnya dicatat berpasangan
    c.arusBeli.push(beli ? solLamport : 0); // trade beli menyumbang arus beli
    c.arusJual.push(beli ? 0 : solLamport); // trade jual menyumbang arus jual
    c.arusPembeli.push(beli ? dompet : ''); // dompet hanya dicatat untuk sisi beli
    c.jumlahTrade += 1; // satu trade lagi masuk hitungan denyut
    c.slotTerakhir = slot; // kesegaran catatan diperbarui
    if (c.deretHarga.length > 48) { c.deretHarga.shift(); c.deretSlot.shift(); } // cincin harga dibatasi 48 entri
    if (c.arusBeli.length > 40) { c.arusBeli.shift(); c.arusJual.shift(); c.arusPembeli.shift(); } // deret arus dibatasi 40 entri
  }

  // Ekuitas kasar warung: kas bebas akun ditambah taksiran jual bersih semua posisi terbuka.
  function ekuitasKasar(state: BotState): number {
    let total = Number(state.cash); // mulai dari kas yang benar-benar di tangan
    const ongkos = state.txFeeLamports(); // ongkos tx per order menurut hello
    for (const [mint, pegang] of state.positions) { // kelilingi posisi terbuka satu per satu
      const kurva = state.curves.get(mint); // reserves terakhir mint ini menurut shim
      if (kurva === undefined) continue; // tanpa kurva tidak ada taksiran, lewati saja
      total += Number(taksiranJualBersih(pegang.token_amount, kurva.virtual_quote_reserves, kurva.virtual_token_reserves, ongkos)); // nilai posisi pada harga kini
    }
    return total; // ekuitas dalam lamport sebagai number
  }

  // Urutan kandidat beli: skor momentum-arus tertinggi dulu, seri dipecah mint agar deterministik.
  function urutKandidat(daftar: { mint: string; skor: number; stake: bigint }[]): { mint: string; skor: number; stake: bigint }[] {
    return daftar.sort((a, b) => (b.skor - a.skor) || (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0)); // skor turun, lalu mint naik
  }

  return {
    // Sambutan hello: catat modal awal, puncak ekuitas dimulai dari sana.
    onHello(state: BotState): void {
      modalAwal = Number(state.hello.capital.lamports); // modal resmi dari harness
      ekuitasPuncak = modalAwal; // belum ada untung, puncak = modal
    },

    // Jantung warung: tiap batch, catat event, urus exit dulu, baru pikirkan beli.
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      if (slotPertama < 0) slotPertama = state.slot; // jam replay warung mulai berdetak di batch pertama
      const ongkosTx = state.txFeeLamports(); // ongkos tx resmi: base + priority dari hello
      const orders: OrderInput[] = []; // keranjang order batch ini
      const batasOrder = state.hello.caps.max_orders_per_batch; // jangan pernah melewati cap harness

      // Langkah nol: baca fills — round-trip yang tuntas dicatat, cooldown dipasang dari hasil jual.
      for (const f of batch.fills) { // fills yang baru mendarat sejak batch lalu
        if (f.status !== 'filled') continue; // reject/failed tidak mengubah buku round-trip
        if (f.side === 'buy') { // buy terisi: catat modal yang masuk ke mint ini
          pernahBeli.set(f.mint, (pernahBeli.get(f.mint) ?? 0n) + BigInt(f.quote_lamports)); // akumulasi SOL beli terisi
          modalTrip.set(f.mint, (modalTrip.get(f.mint) ?? 0) + Number(BigInt(f.quote_lamports)) + Number(ongkosTx)); // modal sejati trip: harga beli plus ongkos tx
        } else { // sell terisi: posisi pulang, hitung apakah memenuhi guardrail
          const modalMasuk = pernahBeli.get(f.mint) ?? 0n; // SOL yang pernah masuk ke mint ini
          if (modalMasuk >= STAKE_GUARDRAIL) sudahPulang.add(f.mint); // round-trip >=0.01 SOL resmi terhitung
          const modalAwalTrip = modalTrip.get(f.mint) ?? 0; // modal sejati trip yang baru pulang
          if (modalAwalTrip > 0 && !anakLebar.has(f.mint)) { // trip sleeve utama: masuk termometer regime
            riwayatPnl.push(Number(BigInt(f.quote_lamports)) - Number(ongkosTx) - modalAwalTrip); // PnL bersih trip ini dalam lamport
            if (riwayatPnl.length > 12) riwayatPnl.shift(); // termometer hanya membaca dua belas trip terakhir
          }
          modalTrip.delete(f.mint); // buku trip mint ini ditutup
          const kartuLama = kartu.get(f.mint); // kartu posisi yang baru saja ditutup
          const rugi = kartuLama !== undefined && kartuLama.puncakRet < 0; // kasar: tidak pernah hijau = kalah
          istirahatSampai.set(f.mint, state.slot + (rugi ? setelan.cooldownKalahSlot : setelan.cooldownUmumSlot)); // mint istirahat dulu
          kartu.delete(f.mint); // kartu posisi dibuang, posisi sudah tidak ada
          anakLebar.delete(f.mint); // status anak breadth ikut selesai
        }
      }

      // Langkah satu: catat semua event batch ini ke buku sebelum keputusan apa pun diambil.
      for (const e of batch.events) { // event se-slot dalam urutan chain
        if (e.event === 'CreateEvent') { // coin baru lahir: buka halaman buku untuknya
          const harga = hargaDariReserves(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves)); // harga lahir dari reserves awal
          buku.set(e.mint, { lahirSlot: e.slot, hargaLahir: harga, deretHarga: [harga], deretSlot: [e.slot], arusBeli: [], arusJual: [], arusPembeli: [], jumlahTrade: 0, slotTerakhir: e.slot }); // halaman baru berisi harga lahir
        } else if (e.event === 'TradeEvent') { // trade lewat: harga post-trade + arus dicatat
          const harga = hargaDariReserves(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves)); // harga sesudah trade ini
          catatTrade(e.mint, e.slot, harga, e.is_buy, Number(BigInt(e.sol_amount)), e.user); // masukkan ke buku catatan
        }
      }

      // Langkah dua: kartu posisi disegarkan — posisi baru dapat kartu, puncak harga/return diperbarui.
      for (const [mint, pegang] of state.positions) { // posisi yang benar-benar dipegang akun
        const kurva = state.curves.get(mint); // reserves terakhir untuk taksiran
        if (kurva === undefined) continue; // tanpa kurva kartu tidak bisa dinilai
        const harga = hargaDariReserves(kurva.virtual_quote_reserves, kurva.virtual_token_reserves); // harga kini posisi ini
        let k = kartu.get(mint); // kartu lama bila posisi ini sudah dikenal
        if (k === undefined) { // posisi baru muncul (buy baru terisi): buat kartu segar
          k = { masukSlot: state.slot, puncakRet: -1, puncakHarga: harga, dariLebar: anakLebar.has(mint), tahanMerah: 0 }; // masuk sekarang, puncak mulai dari harga kini, penghitung konfirmasi nol
          kartu.set(mint, k); // simpan kartu ke rak posisi
        }
        const modalPosisi = Number(pegang.cost_lamports) + Number(ongkosTx); // cost kurva + ongkos buy = modal sejati
        const nilaiKini = Number(taksiranJualBersih(pegang.token_amount, kurva.virtual_quote_reserves, kurva.virtual_token_reserves, ongkosTx)); // nilai jual bersih kini
        const retKini = modalPosisi > 0 ? nilaiKini / modalPosisi - 1 : 0; // return bersih estimasi saat ini
        if (retKini > k.puncakRet) k.puncakRet = retKini; // puncak return digeser naik bila perlu
        if (harga > k.puncakHarga) k.puncakHarga = harga; // puncak harga digeser naik bila perlu
      }
      for (const mint of [...kartu.keys()]) { // kartu yatim (posisi hilang tanpa fill jual kita, mis. complete)
        if (!state.positions.has(mint)) kartu.delete(mint); // buang kartu yang posisinya sudah tidak ada
      }

      // Langkah tiga: ekuitas dan drawdown — rem darurat portofolio sebelum beli apa pun.
      const ekuitas = ekuitasKasar(state); // ekuitas kasar batch ini
      if (ekuitas > ekuitasPuncak) ekuitasPuncak = ekuitas; // puncak ekuitas mengikuti bila naik
      const ddKini = ekuitasPuncak > 0 ? (ekuitasPuncak - ekuitas) / ekuitasPuncak : 0; // drawdown dari puncak
      if (ddKini >= setelan.ddBerhenti && state.slot > remDdSampai) remDdSampai = state.slot + setelan.remDdSlot; // DD jebol: pasang rem berjangka, bukan vonis mati
      if (remDdSampai > 0 && state.slot === remDdSampai) { ekuitasPuncak = ekuitas; bukuBaruSampai = state.slot + setelan.remDdSlot; } // rem lepas: puncak diratchet ke ekuitas kini, buku baru dibuka
      const utamaBerhenti = state.slot < remDdSampai; // selama rem terpasang sleeve utama libur beli, exit tetap jalan
      const pengecilStake = ddKini >= setelan.ddKecilkan || state.slot < bukuBaruSampai ? 0.5 : 1; // DD menengah atau masa buku baru: stake dipotong separuh
      let jumlahPnlTerakhir = 0; // jumlah PnL trip utama terakhir untuk membaca regime
      for (const p of riwayatPnl) jumlahPnlTerakhir += p; // tambahkan semua bacaan termometer
      const regimeBuruk = riwayatPnl.length >= 6 && jumlahPnlTerakhir < 0; // enam trip terakhir merugi: pasar sedang tidak ramah
      const regimeBaik = riwayatPnl.length >= 6 && jumlahPnlTerakhir > 150000000; // enam trip terakhir untung >0.15 SOL: pasar sedang memberi
      const faktorRegime = regimeBuruk ? 0.55 : regimeBaik ? 1.25 : 1; // stake mengikuti cuaca: kecilkan saat buruk, berani sedikit saat baik
      const trenEfektif = setelan.trenPanjangMin + (regimeBuruk ? 0.06 : 0); // regime buruk menuntut tren yang lebih terbukti lagi

      // Langkah empat: EXIT dulu, selalu. Jual penuh per posisi, tanpa sisa debu.
      const jualPending = new Set<string>(); // mint yang sell-nya masih dalam perjalanan
      const beliPending = new Set<string>(); // mint yang buy-nya masih dalam perjalanan
      for (const p of state.pending.values()) { // order yang belum dilaporkan hasilnya
        if (p.order.side === 'sell') jualPending.add(p.order.mint); // jangan dobel jual mint yang sama
        else beliPending.add(p.order.mint); // jangan dobel beli mint yang sama
      }
      for (const [mint, pegang] of state.positions) { // periksa tiap posisi: pulang atau tinggal?
        if (orders.length >= batasOrder) break; // keranjang penuh, exit berikutnya menunggu batch depan
        if (jualPending.has(mint)) continue; // sell sudah dikirim, jangan kirim lagi
        const kurva = state.curves.get(mint); // reserves posisi ini
        const k = kartu.get(mint); // kartu posisi ini
        if (kurva === undefined || k === undefined) continue; // data belum lengkap, jangan nekat jual
        if (kurva.complete) continue; // coin complete ditutup harness sendiri, order kita akan ditolak
        const harga = hargaDariReserves(kurva.virtual_quote_reserves, kurva.virtual_token_reserves); // harga kini
        const modalPosisi = Number(pegang.cost_lamports) + Number(ongkosTx); // modal sejati posisi
        const nilaiKini = Number(taksiranJualBersih(pegang.token_amount, kurva.virtual_quote_reserves, kurva.virtual_token_reserves, ongkosTx)); // nilai jual bersih kini
        const retKini = modalPosisi > 0 ? nilaiKini / modalPosisi - 1 : 0; // return bersih estimasi
        const umurPosisi = state.slot - k.masukSlot; // berapa slot posisi ini sudah ditahan
        const catatan = buku.get(mint); // catatan arus mint ini untuk sinyal balik arah
        const arus = catatan !== undefined ? bacaArus(catatan, setelan.jendelaTrade) : { pangsaBeli: 0.5, pembeliBeda: 0, tradeJendela: 0, masukSol: 0, beliHitung: 0 }; // arus terakhir, netral bila buku kosong
        const targetUntung = k.dariLebar ? setelan.lebarAmbilUntung : setelan.ambilUntung; // target profit sesuai sleeve
        const batasRugi = k.dariLebar ? setelan.lebarPotongRugi : setelan.potongRugi; // stop loss sesuai sleeve
        const batasDiam = k.dariLebar ? setelan.lebarDiamSlot : setelan.diamSlot; // time stop sesuai sleeve
        let alasanKeras = false; // exit keras: langsung jual tanpa konfirmasi
        let alasanLunak = false; // exit lunak: butuh dua batch berturut-turut agar noise satu slot tidak mengusir posisi
        if (retKini >= targetUntung) alasanKeras = true; // target untung tercapai: ambil, jangan serakah
        if (retKini <= setelan.rugiParah) alasanKeras = true; // rugi parah: keluar tanpa menunggu jeda
        if (umurPosisi >= setelan.tahanMaksSlot) alasanKeras = true; // umur absolut habis: pulang apa pun ceritanya
        if (nilaiKini > 0 && nilaiKini <= Number(ongkosTx) * 3) alasanKeras = true; // posisi debu: jual sebelum writeoff di akhir replay
        if (retKini <= batasRugi) alasanLunak = true; // stop loss kena: potong sebelum membengkak, sesudah konfirmasi
        if (k.puncakRet >= setelan.trailingAktif && retKini <= k.puncakRet - setelan.trailingJarak) alasanLunak = true; // trailing: profit puncak mulai luntur
        if (k.puncakHarga > 0 && harga <= k.puncakHarga * 0.8 && retKini < 0) alasanLunak = true; // harga runtuh 20% dari puncak dan posisi merah: momentum benar-benar patah
        if (umurPosisi >= batasDiam && retKini <= setelan.diamRetMaks) alasanLunak = true; // posisi diam tanpa kemajuan: modal diputar
        if (umurPosisi >= 45 && arus.tradeJendela >= 10 && arus.pangsaBeli <= 1 - setelan.arusBalikPangsa && arus.masukSol < 0 && retKini < 0.02) alasanLunak = true; // arus berbalik jual-dominan dengan SOL keluar bersih dan belum untung berarti
        k.tahanMerah = alasanLunak ? k.tahanMerah + 1 : 0; // penghitung konfirmasi naik saat sinyal lunak menyala, reset saat padam
        const alasanPulang = alasanKeras || k.tahanMerah >= 2; // jual bila keras, atau lunak yang sudah terkonfirmasi dua batch
        if (alasanPulang && (umurPosisi >= setelan.jedaJualSlot || retKini <= setelan.rugiParah || retKini >= targetUntung)) { // hormati jeda anti-churn kecuali darurat/target
          orders.push({ side: 'sell', mint, token_amount: pegang.token_amount, max_slippage_bps: setelan.slipJualBps }); // jual penuh: seluruh token posisi ini
          jualPending.add(mint); // tandai agar tidak dobel dalam batch yang sama
        }
      }

      // Langkah lima: hitung ruang beli — slot posisi, eksposur, dan cadangan kas tidak boleh dilanggar.
      const terikat = state.committedPositionCount(); // posisi terbuka + buy pending menurut shim
      let eksposurKini = 0; // total cost posisi terbuka dalam lamport
      for (const pegang of state.positions.values()) eksposurKini += Number(pegang.cost_lamports); // jumlahkan cost semua posisi
      const kasBebas = state.freeCashLamports(); // kas setelah buy pending dan ongkosnya diperhitungkan
      const cadangan = BigInt(Math.floor(setelan.cadanganKasSol * 1e9)); // cadangan kas yang tidak boleh disentuh
      const ruangKas = kasBebas > cadangan ? kasBebas - cadangan : 0n; // kas yang benar-benar boleh dibelanjakan
      const batasEksposur = modalAwal * setelan.eksposurMaks; // plafon eksposur dalam lamport
      let slotPosisi = state.hello.caps.max_open_positions - terikat; // sisa slot posisi yang masih kosong

      // Langkah enam: sleeve utama — saring kandidat momentum selektif dari buku catatan.
      if (!utamaBerhenti && slotPosisi > 0 && ruangKas > 0n && orders.length < batasOrder) { // rem DD, slot, dan kas semua hijau
        const kandidat: { mint: string; skor: number; stake: bigint }[] = []; // daftar calon beli utama
        for (const [mint, catatan] of buku) { // kelilingi semua mint yang pernah tercatat
          if (state.positions.has(mint) || beliPending.has(mint) || jualPending.has(mint)) continue; // sudah dipegang/pending: lewati
          if ((istirahatSampai.get(mint) ?? -1) > state.slot) continue; // mint sedang cooldown setelah dijual
          const kurva = state.curves.get(mint); // reserves terakhir mint ini
          if (kurva === undefined || kurva.complete) continue; // coin complete tidak dibeli, titik
          const umurCoin = state.slot - catatan.lahirSlot; // umur coin dalam slot
          if (umurCoin < setelan.umurMinSlot || umurCoin > setelan.umurMaksSlot) continue; // terlalu bayi atau terlalu uzur
          if (catatan.jumlahTrade < setelan.tradeMin) continue; // denyut trade belum cukup untuk dibaca
          if (state.slot - catatan.slotTerakhir > setelan.segarMaksSlot) continue; // coin sepi melebihi batas segar: momentumnya sudah dingin sebelum order mendarat
          const realSol = Number(kurva.real_quote_reserves) / 1e9; // likuiditas nyata coin dalam SOL
          if (realSol < setelan.realMinSol) continue; // terlalu tipis: order kita sendiri menggeser harga
          if (realSol > setelan.realMaksSol) continue; // nyaris complete: zona buangan, sisa ruang naik tidak sebanding
          const harga = hargaDariReserves(kurva.virtual_quote_reserves, kurva.virtual_token_reserves); // harga kini coin
          if (harga <= 0 || catatan.hargaLahir <= 0) continue; // harga tidak masuk akal, lewati
          if (harga / catatan.hargaLahir - 1 > setelan.dariLahirMaks) continue; // sudah parabola dari lahir: jangan beli puncak
          const naik = naikPendek(catatan, setelan.mundurTrade); // momentum harga jendela pendek
          if (naik < setelan.naikPendekMin || naik > setelan.naikPendekMaks) continue; // momentum kurang atau sudah kebablasan
          if (naikPendek(catatan, 3) <= 0) continue; // tiga trade terakhir harus masih naik: tarikan sudah selesai, bukan sedang jatuh
          let hargaTerendahCincin = Infinity; // harga terendah cincin untuk mengukur ayunan liar
          for (const h of catatan.deretHarga) if (h < hargaTerendahCincin) hargaTerendahCincin = h; // sapu cincin mencari lantai harga
          const trenPanjang = naikPendek(catatan, 20); // tren melawan harga ~20 trade lalu
          if (trenPanjang < trenEfektif) continue; // tren panjang belum terbukti naik: ini cuma lonjakan
          let puncakCincin = 0; // harga tertinggi di cincin catatan
          for (const h of catatan.deretHarga) if (h > puncakCincin) puncakCincin = h; // sapu cincin mencari puncak
          if (puncakCincin > 0 && harga < puncakCincin * (1 - setelan.tarikMundurMaks)) continue; // harga sudah runtuh dari puncak cincin: pisau jatuh, minggir
          if (puncakCincin > 0 && harga > puncakCincin * (1 - setelan.tarikMundurMin)) continue; // harga masih menempel di puncak: tunggu tarikan, jangan beli ujung lilin
          if (hargaTerendahCincin > 0 && puncakCincin / hargaTerendahCincin > setelan.rentangMaks) continue; // ayunan cincin terlalu liar: stop-loss tidak akan bekerja waras di coin ini
          const arus = bacaArus(catatan, setelan.jendelaTrade); // bacaan arus beli vs jual
          if (arus.pangsaBeli < setelan.pangsaBeliMin) continue; // arus beli belum mendominasi
          if (arus.masukSol < setelan.arusMasukMinSol) continue; // SOL bersih yang masuk belum cukup berarti
          if (arus.beliHitung < setelan.beliHitungMin) continue; // hitungan trade beli belum menunjukkan keramaian
          if (arus.pembeliBeda < setelan.pembeliBedaMin) continue; // keramaian semu satu dompet: lewati
          const capBeli = state.maxBuyLamports(mint); // cap 1% real reserve menurut harness
          if (capBeli <= 0n) continue; // cap nol berarti tidak ada ruang beli yang sah
          const skorAwal = naik * 60 + trenPanjang * 40 + arus.pangsaBeli * 12 + Math.min(arus.masukSol, 12) + Math.min(realSol, 60) / 10 + arus.pembeliBeda; // skor keyakinan kandidat ini
          const skalaSkor = Math.min(1.4, Math.max(0.7, 0.7 + skorAwal / 60)); // kandidat meyakinkan dapat stake lebih besar, yang pas-pasan lebih kecil
          const impian = BigInt(Math.floor(setelan.modalPorsiSol * pengecilStake * faktorRegime * skalaSkor * 1e9)); // stake impian setelah pengecil DD, regime, dan skala skor
          let stake = impian < capBeli ? impian : (capBeli * 92n) / 100n; // stake dibatasi cap dengan napas 8%
          const porsiKas = ruangKas / 6n; // satu buy tidak boleh menelan lebih dari seperenam ruang kas
          if (stake > porsiKas) stake = porsiKas; // porsi kas menang bila lebih kecil
          if (stake < BigInt(Math.floor(setelan.stakeMinSol * 1e9))) continue; // stake terlalu kecil untuk ongkos tx
          if (eksposurKini + Number(stake) > batasEksposur) continue; // plafon eksposur portofolio tidak boleh jebol
          kandidat.push({ mint, skor: skorAwal, stake }); // kandidat lolos semua saringan masuk daftar dengan skor keyakinannya
        }
        const terpilih = urutKandidat(kandidat).slice(0, Math.min(setelan.beliPerBatch, slotPosisi)); // ambil yang terbaik sebatas slot dan batas batch
        for (const c of terpilih) { // kirim buy terpilih satu per satu
          if (orders.length >= batasOrder) break; // keranjang order penuh, berhenti
          orders.push({ side: 'buy', mint: c.mint, quote_lamports: c.stake, max_slippage_bps: setelan.slipBeliBps }); // buy sleeve utama dengan stake hasil saringan
          beliPending.add(c.mint); // tandai agar breadth tidak dobel mint yang sama
          slotPosisi -= 1; // satu slot posisi terpakai
          eksposurKini += Number(c.stake); // eksposur bertambah oleh buy ini
        }
      }

      // Langkah tujuh: sleeve breadth — kejar guardrail 20 coin round-trip dengan stake kecil dan exit cepat.
      const berjalanSlot = state.slot - slotPertama; // berapa lama replay sudah berjalan menurut jam warung
      let hitunganPulang = sudahPulang.size; // distinct coin yang round-trip-nya sudah tuntas
      for (const mint of state.positions.keys()) if (!sudahPulang.has(mint)) hitunganPulang += 1; // posisi terbuka dihitung calon pulang
      if (berjalanSlot >= setelan.lebarMulaiSlot && hitunganPulang < setelan.lebarTargetCoin && slotPosisi > 0 && orders.length < batasOrder) { // guardrail belum aman dan slot tersedia
        const calonLebar: { mint: string; skor: number; stake: bigint }[] = []; // calon round-trip kecil
        for (const [mint, catatan] of buku) { // cari coin likuid yang belum pernah ditradingkan
          if (pernahBeli.has(mint) || sudahPulang.has(mint)) continue; // breadth hanya coin yang benar-benar baru
          if (state.positions.has(mint) || beliPending.has(mint) || jualPending.has(mint)) continue; // sedang dipegang/pending: lewati
          const kurva = state.curves.get(mint); // reserves calon breadth
          if (kurva === undefined || kurva.complete) continue; // coin complete tidak bisa round-trip
          const umurCoin = state.slot - catatan.lahirSlot; // umur calon dalam slot
          if (umurCoin < 30 || umurCoin > setelan.umurMaksSlot) continue; // breadth pun menghindari coin bayi dan uzur
          if (catatan.jumlahTrade < 10) continue; // butuh denyut trade yang lebih meyakinkan
          if (state.slot - catatan.slotTerakhir > 80) continue; // coin harus masih hidup barusan ini
          const realSol = Number(kurva.real_quote_reserves) / 1e9; // likuiditas calon breadth
          if (realSol < 20 || realSol > setelan.realMaksSol) continue; // breadth memilih coin likuid pita aman agar exit-nya mulus
          const naik = naikPendek(catatan, setelan.mundurTrade); // momentum pendek calon
          if (naik < -0.02 || naik > 0.4) continue; // breadth menghindari coin yang sedang jatuh atau parabola
          if (naikPendek(catatan, 20) < 0.02) continue; // breadth pun minta tren panjang sedikit positif
          const arus = bacaArus(catatan, setelan.jendelaTrade); // arus calon breadth
          if (arus.pangsaBeli < 0.55) continue; // arus jual dominan: round-trip kecil pun jangan
          const capBeli = state.maxBuyLamports(mint); // cap beli calon breadth
          const stakeLebar = BigInt(Math.floor(setelan.lebarStakeSol * 1e9)); // stake breadth yang direncanakan
          if (capBeli < stakeLebar) continue; // cap tidak cukup untuk stake breadth: lewati
          const skor = arus.pangsaBeli * 10 + Math.min(realSol, 60) / 5 + naik * 20; // skor breadth: arus dan likuiditas utama
          calonLebar.push({ mint, skor, stake: stakeLebar }); // calon breadth masuk daftar
        }
        const pilihanLebar = urutKandidat(calonLebar).slice(0, 1); // satu round-trip breadth per batch saja
        for (const c of pilihanLebar) { // kirim buy breadth terpilih
          if (state.freeCashLamports() <= cadangan + c.stake) break; // cadangan kas tetap tidak boleh disentuh
          orders.push({ side: 'buy', mint: c.mint, quote_lamports: c.stake, max_slippage_bps: setelan.slipBeliBps }); // buy breadth kecil untuk hitungan guardrail
          anakLebar.add(c.mint); // tandai anak breadth agar exit-nya memakai aturan cepat
        }
      }

      return orders.slice(0, batasOrder); // keranjang akhir tidak pernah melewati cap harness
    },
  };
}
