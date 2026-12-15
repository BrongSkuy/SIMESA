/**
 * Seeder khusus Mading dan Informasi Sekolah (Fitur 7).
 * Mendelegasikan ke `seedMadingScenarios` agar seluruh skenario Fitur 7 terisi lengkap.
 * Dapat dijalankan mandiri (`npx tsx src/db/seed-mading.ts`) maupun dipanggil dari `src/db/seed.ts`.
 */
import "dotenv/config";
import { seedMadingScenarios } from "./seed-mading-scenarios";

export async function seedMadingDefaults(): Promise<{ inserted: number }> {
  const res = await seedMadingScenarios({ reset: false });
  return { inserted: res.insertedPosts };
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, "/").endsWith("src/db/seed-mading.ts");

if (isDirectRun) {
  const shouldReset = process.argv.includes("--reset");
  seedMadingScenarios({ reset: shouldReset })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Mading seed failed:", err);
      process.exit(1);
    });
}
