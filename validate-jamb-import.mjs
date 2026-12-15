import fs from "node:fs";
import path from "node:path";

const file = path.join(
  process.cwd(),
  "data",
  "import-jamb-institutions.sql"
);

const sql = fs.readFileSync(file, "utf8");

const updates = (sql.match(/UPDATE public\.institutions/gi) || []).length;
const inserts = (sql.match(/INSERT INTO public\.institutions/gi) || []).length;

const checks = {
  correctUpdates: updates === 40,
  correctInsertBatches: inserts === 17,
  hasBegin: /^\s*--[\s\S]*?\bBEGIN;/i.test(sql),
  hasCommit: /\bCOMMIT\s*;/i.test(sql),
  hasUpsert: /ON CONFLICT \(jamb_institution_id\)/i.test(sql),
  noDrop: !/\bDROP\s+(TABLE|DATABASE|SCHEMA|INDEX)\b/i.test(sql),
  noTruncate: !/\bTRUNCATE\b/i.test(sql),
  noDelete: !/\bDELETE\s+FROM\b/i.test(sql)
};

console.log("\n===== SQL VALIDATION =====");
console.log("UPDATE statements:", updates);
console.log("INSERT batches:", inserts);
console.log("File size:", (Buffer.byteLength(sql) / 1024).toFixed(2), "KB");

for (const [name, passed] of Object.entries(checks)) {
  console.log(`${passed ? "PASS" : "FAIL"}: ${name}`);
}

const passed = Object.values(checks).every(Boolean);

console.log("\nRESULT:", passed ? "VALIDATION PASSED" : "VALIDATION FAILED");

if (!passed) process.exitCode = 1;