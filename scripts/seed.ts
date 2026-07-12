import { seedDatabase } from "../lib/seed";
import { getDb } from "../lib/db";

const start = Date.now();
const db = getDb();
const { now, counts } = seedDatabase(db);
const elapsed = ((Date.now() - start) / 1000).toFixed(1);

console.log(`\n  SDAL seed complete in ${elapsed}s`);
console.log(`  "now" = ${now.toISOString()}\n`);
for (const [table, count] of Object.entries(counts)) {
  console.log(`  ${table.padEnd(14)} ${count.toLocaleString()}`);
}
console.log("");
db.close();
