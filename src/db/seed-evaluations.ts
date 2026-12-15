/**
 * Seeder khusus Feedback dan Evaluasi Guru (Fitur 11).
 * Mendelegasikan ke `seedEvaluationScenarios` agar seluruh skenario Fitur 11 terisi lengkap.
 * Dapat dijalankan mandiri (`npx tsx src/db/seed-evaluations.ts`) maupun dipanggil dari `src/db/seed.ts`.
 */
import "dotenv/config";
import { seedEvaluationScenarios } from "./seed-evaluations-scenarios";

export async function seedEvaluationDefaults(): Promise<{ inserted: number }> {
  const res = await seedEvaluationScenarios({ reset: false });
  return { inserted: res.insertedResponses };
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, "/").endsWith("src/db/seed-evaluations.ts");

if (isDirectRun) {
  const shouldReset = process.argv.includes("--reset");
  seedEvaluationScenarios({ reset: shouldReset })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Evaluation seed failed:", err);
      process.exit(1);
    });
}
