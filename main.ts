// Pintu masuk warung-tape-ketan: grader menjalankan `node main.ts`, shim membaca stdin dan menulis stdout.
// Seluruh otak tinggal di strategy.ts; file ini hanya membuka pintu dan menyerahkan setelan awal.
import { runBot } from './vendor/makefun-bot.ts'; // shim resmi kit yang sudah disalin ke vendor
import { buatBotWarung, SETELAN_AWAL } from './strategy.ts'; // pabrik bot warung beserta resep awalnya

await runBot(buatBotWarung(SETELAN_AWAL)); // buka warung: satu bot, satu setelan, deterministik penuh
