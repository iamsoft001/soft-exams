
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const dataDir = path.join(process.cwd(), "data");

const rawPath = path.join(dataDir, "jamb-institutions-raw.json");
const reportPath = path.join(dataDir, "jamb-institution-matching-report.json");
const outputPath = path.join(dataDir, "import-jamb-institutions.sql");

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function extractOfficialRecords(data) {
  // The downloaded JAMB file is a direct array.
  if (Array.isArray(data)) return data;

  if (Array.isArray(data?.data?.data)) return data.data.data;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.institutions)) return data.institutions;

  throw new Error("Could not locate official JAMB institution records.");
}
function sql(value) {
  if (value === null || value === undefined || value === "") {
    return "NULL";
  }

  return "'" + String(value).replace(/'/g, "''") + "'";
}

function jsonSql(value) {
  return sql(JSON.stringify(value)) + "::jsonb";
}

function institutionType(record) {
  const name = String(record.title || "").toUpperCase();
  const type = Number(record.inst_type);

  if (type === 1) return "college_of_education";

  if (type === 2) {
    return name.includes("POLYTECHNIC")
      ? "polytechnic"
      : "monotechnic";
  }

  if (type === 4) {
    if (name.includes("UNIVERSITY")) return "university";
    if (name.includes("COLLEGE OF EDUCATION")) {
      return "college_of_education";
    }
    return "other";
  }

  return "other";
}

function main() {
  const rawData = readJson(rawPath);
  const report = readJson(reportPath);

  const officialRecords = extractOfficialRecords(rawData);
  const matchedRecords = report.matched_existing_records || [];

  if (officialRecords.length !== 1681) {
    throw new Error(
      `Expected 1681 official records, found ${officialRecords.length}.`
    );
  }

  if (matchedRecords.length !== 40) {
    throw new Error(
      `Expected 40 matched existing records, found ${matchedRecords.length}.`
    );
  }

  const matchedByJambId = new Map(
    matchedRecords.map(record => [
      String(record.jamb_institution_id),
      record
    ])
  );

  const matchedIds = new Set();
  const newRecords = [];

  for (const record of officialRecords) {
    const match = matchedByJambId.get(String(record.id));

    if (match) {
      matchedIds.add(String(record.id));
    } else {
      newRecords.push(record);
    }
  }

  if (matchedIds.size !== 40 || newRecords.length !== 1641) {
    throw new Error("Matching totals do not agree. Import cancelled.");
  }

  const statements = [];

  statements.push(`-- SOFT EXAMS: Official JAMB institution import
-- Official records: ${officialRecords.length}
-- Existing UUIDs preserved: ${matchedIds.size}
-- New records: ${newRecords.length}
-- Generated: ${new Date().toISOString()}

BEGIN;

`);

  // Update existing records without changing their UUIDs
  // or their existing institution_type values.
  for (const record of officialRecords) {
    const match = matchedByJambId.get(String(record.id));
    if (!match) continue;

    statements.push(`
UPDATE public.institutions
SET
    name = ${sql(record.title)},
    ownership = ${sql(record.ownership)},
    state = ${sql(record.state)},
    jamb_institution_id = ${Number(record.id)},
    jamb_inst_type = ${Number(record.inst_type)},
    jamb_inst_category = ${Number(record.inst_category)},
    daps_code = ${sql(record.daps_code)},
    caps_code = ${sql(record.caps_code)},
    abbreviation = ${sql(record.abbreviation)},
    official_address = ${sql(record.address)},
    school_name = ${sql(record.school_name)},
    jamb_raw_data = ${jsonSql(record)},
    active = TRUE
WHERE id = ${sql(match.existing_uuid)}::uuid;

`);
  }

  // Insert new official records in batches.
  const batchSize = 100;

  const columns = [
    "id",
    "name",
    "institution_type",
    "ownership",
    "state",
    "jamb_code",
    "active",
    "created_at",
    "jamb_institution_id",
    "jamb_inst_type",
    "jamb_inst_category",
    "daps_code",
    "caps_code",
    "abbreviation",
    "official_address",
    "school_name",
    "jamb_raw_data"
  ];

  for (let start = 0; start < newRecords.length; start += batchSize) {
    const batch = newRecords.slice(start, start + batchSize);

    const values = batch.map(record => {
      return `(
        ${sql(crypto.randomUUID())}::uuid,
        ${sql(record.title)},
        ${sql(institutionType(record))},
        ${sql(record.ownership)},
        ${sql(record.state)},
        NULL,
        TRUE,
        NOW(),
        ${Number(record.id)},
        ${Number(record.inst_type)},
        ${Number(record.inst_category)},
        ${sql(record.daps_code)},
        ${sql(record.caps_code)},
        ${sql(record.abbreviation)},
        ${sql(record.address)},
        ${sql(record.school_name)},
        ${jsonSql(record)}
      )`;
    });

    statements.push(`
INSERT INTO public.institutions (
    ${columns.join(", ")}
)
VALUES
${values.join(",\n")}
ON CONFLICT (jamb_institution_id)
WHERE jamb_institution_id IS NOT NULL
DO UPDATE SET
    name = EXCLUDED.name,
    ownership = EXCLUDED.ownership,
    state = EXCLUDED.state,
    jamb_inst_type = EXCLUDED.jamb_inst_type,
    jamb_inst_category = EXCLUDED.jamb_inst_category,
    daps_code = EXCLUDED.daps_code,
    caps_code = EXCLUDED.caps_code,
    abbreviation = EXCLUDED.abbreviation,
    official_address = EXCLUDED.official_address,
    school_name = EXCLUDED.school_name,
    jamb_raw_data = EXCLUDED.jamb_raw_data,
    active = TRUE;

`);
  }

  statements.push(`
COMMIT;

-- Verify the final institution totals after execution.
SELECT
    COUNT(*) AS total_institutions,
    COUNT(jamb_institution_id) AS official_jamb_records,
    COUNT(*) FILTER (
        WHERE jamb_institution_id IS NULL
    ) AS records_without_jamb_id
FROM public.institutions;
`);

  fs.writeFileSync(outputPath, statements.join(""), "utf8");

  console.log("\n===== IMPORT SQL GENERATED =====");
  console.log("Official JAMB records:", officialRecords.length);
  console.log("Existing records to update:", matchedIds.size);
  console.log("New records to insert:", newRecords.length);
  console.log("SQL output:", outputPath);
  console.log("\nNo database changes have been made.");
}

try {
  main();
} catch (error) {
  console.error("\nGENERATION FAILED:");
  console.error(error.message);
  process.exitCode = 1;
}
