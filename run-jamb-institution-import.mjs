
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Client } = pg;

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is missing. Check .env.import.");
  }

  const sqlPath = path.join(
    process.cwd(),
    "data",
    "import-jamb-institutions.sql"
  );

  if (!fs.existsSync(sqlPath)) {
    throw new Error(`SQL file not found: ${sqlPath}`);
  }

  const sql = fs.readFileSync(sqlPath, "utf8");

  if (!/\bBEGIN\s*;/i.test(sql) || !/\bCOMMIT\s*;/i.test(sql)) {
    throw new Error("SQL transaction markers are missing.");
  }

  console.log("Connecting to Supabase...");

  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30000,
    query_timeout: 600000
  });

  try {
    await client.connect();
    console.log("Connected successfully.");
    console.log("Import file size:", (Buffer.byteLength(sql) / 1024).toFixed(2), "KB");
    console.log("Starting institution import...");

    await client.query(sql);

    console.log("\nIMPORT COMPLETED SUCCESSFULLY!");

    const result = await client.query(`
      SELECT
        COUNT(*) AS total_institutions,
        COUNT(*) FILTER (
          WHERE jamb_institution_id IS NOT NULL
        ) AS linked_to_jamb,
        COUNT(DISTINCT jamb_institution_id) AS unique_jamb_ids
      FROM public.institutions;
    `);

    console.log("\nDATABASE VERIFICATION:");
    console.table(result.rows);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("\nIMPORT FAILED:");
  console.error(error.message);
  process.exitCode = 1;
});
