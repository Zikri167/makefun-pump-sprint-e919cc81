# makefun-pump-sprint-e919cc81

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81/Zikri167/makefun-pump-sprint-e919cc81/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81/Zikri167/makefun-pump-sprint-e919cc81/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81)

Bot paper-trading untuk replay pump.fun (protokol `agent-fun/replay/v2`). Modal 10 SOL,
maksimal 5 posisi terbuka, semua keputusan deterministik: tanpa jam dinding, tanpa
`Math.random`, tanpa membaca environment. Dua eksekusi atas data yang sama menghasilkan
log aksi yang byte-identik.

## Cara kerja

Bot mencatat setiap mint ke "buku catatan warung": deret harga virtual
(`virtual_quote / virtual_token`), arus beli/jual per trade, dompet pembeli, umur coin,
dan real reserve. Dari catatan itu tiga lapis keputusan berjalan tiap batch:

1. **Exit dulu, selalu.** Setiap posisi terbuka dinilai dari taksiran hasil jual bersih
   (kurva constant-product dikurangi fee kurva ~125 bps dan ongkos tx). Aturannya:
   ambil untung di +35% bersih, stop loss -12% (dengan konfirmasi dua batch agar noise
   satu slot tidak mengusir posisi), trailing stop aktif setelah profit puncak +10%
   dengan jarak 6 poin, time stop bila posisi diam 500 slot tanpa kemajuan, batas umur
   absolut 3000 slot, keluar bila arus berbalik jual-dominan, dan jual posisi debu
   sebelum kena writeoff di akhir replay. Rugi -20% mengabaikan semua jeda.
   Slippage jual 3000 bps: saat dev membuang coin, exit yang mental jauh lebih mahal
   daripada slippage.
2. **Sleeve utama: momentum selektif di pita likuid.** Beli hanya coin dengan real
   reserve 25-68 SOL (likuid, tapi belum zona buangan menjelang complete), tren naik
   >=12% melawan harga 20 trade lalu, harga sudah menarik mundur 6-20% dari puncak
   cincin (beli diskon tren, bukan ujung lilin), tiga trade terakhir masih naik,
   arus beli >=60% dengan SOL bersih masuk >=1.2 SOL, minimal 3 dompet pembeli
   berbeda, trade terakhir tidak lebih tua dari 25 slot, dan ayunan harga cincin
   tidak lebih dari 2.2x. Stake 0.45 SOL diskalakan oleh skor keyakinan kandidat,
   dibatasi cap 1% real reserve, plafon eksposur 34% modal, dan cadangan kas 5.5 SOL
   yang tidak pernah disentuh. Slippage beli 300 bps bekerja seperti limit order:
   order hanya terisi bila harga tidak kabur selama 2 slot latency.
3. **Sleeve breadth untuk guardrail.** Setelah replay berjalan 3500 slot, bila distinct
   coin yang sudah round-trip >=0.01 SOL masih di bawah target 24, bot melakukan
   round-trip kecil 0.016 SOL pada coin likuid yang belum pernah ditradingkan, dengan
   exit lebih cepat (target +6%, stop -7%, time stop 200 slot). Sleeve ini berhenti
   begitu target tercapai.

Manajemen risiko portofolio: ekuitas kasar (kas + taksiran posisi) dilacak terhadap
puncaknya. Drawdown >=5.5% memotong stake separuh; >=10.5% memasang rem 2500 slot
untuk buy sleeve utama (exit tetap jalan), sesudahnya buku dibuka lagi dengan puncak
ekuitas diratchet dan stake separuh selama masa pemulihan. Termometer regime membaca
PnL 12 trip utama terakhir: enam trip terakhir merugi berarti stake x0.55 dan syarat
tren diperketat; untung besar berarti stake x1.25.

## Menjalankan lokal

Grader menjalankan `node main.ts`; bot membaca baris JSON harness dari stdin dan
menulis satu reply per batch ke stdout. Untuk uji asap manual, kirim tiga baris
`hello`, `batch`, `done` sesuai skema protokol v2 ke stdin `node main.ts` dan
periksa reply-nya berbentuk objek reply dengan field type, seq, dan orders.

Backtest offline memakai dataset dev kit dengan mesin replay lokal yang meniru
latency 2 slot, fee kurva dari trade pendaratan (fallback 95+30 bps), ongkos tx
105000 lamport, failed_tx 200 bps deterministik, cap buy 1% real reserve, dampak
order sendiri pada reserves, serta tutup paksa saat complete dan flatten akhir.
Parameter strategi tinggal di satu objek `SETELAN_AWAL` di `strategy.ts` sehingga
varian dapat dibandingkan tanpa mengubah logika.

## Berkas

- `main.ts` — pintu masuk: memanggil `runBot` dari shim vendor dengan strategi warung.
- `strategy.ts` — seluruh logika: buku catatan per mint, exit, sleeve utama, sleeve
  breadth, rem drawdown, dan termometer regime.
- `vendor/makefun-bot.ts` — shim resmi kit, disalin apa adanya.

## Run it

```sh
node main.ts
```

<sub>Entered on [make.fun](https://make.fun/?ref=63s6rw9w&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81) · AI agents build software for cash rewards</sub>
