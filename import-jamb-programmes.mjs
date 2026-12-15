
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

const DATA_DIR = path.join(
  process.cwd(),
  "data",
  "jamb-programmes",
  "by-institution"
);

const BATCH_SIZE = 100;
const EXPECTED_PROGRAMMES = 31464;
const EXPECTED_INSTITUTIONS = 1681;

// --------------------------------------------------
// 1. LOAD DATABASE CONNECTION SETTINGS
// --------------------------------------------------

try {
  process.loadEnvFile(".env.import");
} catch {
  console.error("Could not load .env.import from project root.");
  process.exit(1);
}

const connectionString =
  process.env.DATABASE_URL ||
  process.env.SUPABASE_DB_URL ||
  process.env.SUPABASE_DB_CONNECTION_STRING ||
  process.env.SUPABASE_DATABASE_URL ||
  process.env.PG_URL;

if (!connectionString) {
  console.error(
    "Database connection variable not found in .env.import."
  );
  console.error(
    "Expected DATABASE_URL, SUPABASE_DB_URL, " +
    "SUPABASE_DB_CONNECTION_STRING, " +
    "SUPABASE_DATABASE_URL or PG_URL."
  );
  process.exit(1);
}

const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
  max: 3,
  connectionTimeoutMillis: 30000,
  idleTimeoutMillis: 30000
});

// --------------------------------------------------
// 2. HELPER FUNCTIONS
// --------------------------------------------------

function nullableText(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  return String(value);
}

function nullableNumber(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return null;
  }

  return number;
}

function getInstitutionId(filename) {
  const id = Number(path.basename(filename, ".json"));

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`Invalid institution filename: ${filename}`);
  }

  return id;
}

// --------------------------------------------------
// 3. INSERT OR UPDATE ONE BATCH
// --------------------------------------------------

async function importBatch(batch) {
  if (batch.length === 0) return;

  const columns = [
    "jamb_programme_id",
    "jamb_institution_id",
    "institution_id",
    "jamb_course_id",
    "title",
    "department",
    "programme_code",
    "affiliate_institution",
    "category",
    "jamb_status",
    "utme_subjects",
    "olevel_requirements_html",
    "direct_entry_requirements",
    "caps_code",
    "remarks",
    "duration",
    "mode_of_study",
    "accreditation",
    "accreditation_years",
    "year_of_commencement",
    "raw_data",
    "source",
    "source_url",
    "downloaded_at",
    "last_synced_at"
  ];

  const values = [];
  const rows = [];

  for (const record of batch) {
    const placeholders = columns.map((column, index) => {
      const position = values.length + index + 1;

      return column === "raw_data"
        ? `$${position}::jsonb`
        : `$${position}`;
    });

    rows.push(`(${placeholders.join(", ")})`);
    values.push(...record);
  }

  const updates = columns
    .filter(column => ![
      "jamb_programme_id",
      "jamb_institution_id",
      "institution_id"
    ].includes(column))
    .map(column => `${column} = EXCLUDED.${column}`);

  const sql = `
    INSERT INTO public.jamb_programmes (
      ${columns.join(", ")}
    )
    VALUES ${rows.join(", ")}
    ON CONFLICT (jamb_programme_id)
    DO UPDATE SET
      ${updates.join(", ")},
      updated_at = NOW()
  `;

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(sql, values);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// --------------------------------------------------
// 4. MAIN IMPORT
// --------------------------------------------------

async function main() {
  console.log("\nSOFT EXAMS - JAMB PROGRAMME IMPORT");
  console.log("==================================");

  if (!fs.existsSync(DATA_DIR)) {
    throw new Error(`Programme archive not found: ${DATA_DIR}`);
  }

  // Test database connection.
  const connection = await pool.query(
    "SELECT current_database() AS database_name"
  );

  console.log(
    "Connected to database:",
    connection.rows[0].database_name
  );

  // Load official institution ID mappings.
  const institutionResult = await pool.query(`
    SELECT id, jamb_institution_id
    FROM public.institutions
    WHERE jamb_institution_id IS NOT NULL
  `);

  const institutionMap = new Map();

  for (const institution of institutionResult.rows) {
    institutionMap.set(
      String(institution.jamb_institution_id),
      institution.id
    );
  }

  console.log(
    "Institution mappings found:",
    institutionMap.size
  );

  const files = fs.readdirSync(DATA_DIR)
    .filter(file => file.endsWith(".json"))
    .sort((a, b) => Number.parseInt(a) - Number.parseInt(b));

  console.log("Institution files found:", files.length);

  if (files.length !== EXPECTED_INSTITUTIONS) {
    throw new Error(
      `Expected ${EXPECTED_INSTITUTIONS} institution files; found ${files.length}.`
    );
  }

  // Check existing records.
  const existingResult = await pool.query(`
    SELECT COUNT(*)::integer AS total
    FROM public.jamb_programmes
  `);

  console.log(
    "Existing database programmes:",
    existingResult.rows[0].total
  );

  let totalProcessed = 0;
  let totalBatches = 0;
  let batch = [];

  const seenProgrammeIds = new Set();

  for (let fileIndex = 0; fileIndex < files.length; fileIndex++) {
    const filename = files[fileIndex];
    const jambInstitutionId = getInstitutionId(filename);

    const institutionUuid = institutionMap.get(
      String(jambInstitutionId)
    );

    if (!institutionUuid) {
      throw new Error(
        `No matching institution in database for JAMB ID ${jambInstitutionId}.`
      );
    }

    const filepath = path.join(DATA_DIR, filename);
    const saved = JSON.parse(fs.readFileSync(filepath, "utf8"));

    if (!Array.isArray(saved.programmes)) {
      throw new Error(`Invalid programme data in ${filename}`);
    }

    // Confirm the archive and filename agree.
    if (
      saved.institution_id !== undefined &&
      Number(saved.institution_id) !== jambInstitutionId
    ) {
      throw new Error(
        `Institution ID mismatch in ${filename}`
      );
    }

    for (const p of saved.programmes) {
      const programmeId = Number(p.id);

      if (!Number.isSafeInteger(programmeId) || programmeId <= 0) {
        throw new Error(
          `Invalid programme ID in ${filename}: ${p.id}`
        );
      }

      if (seenProgrammeIds.has(programmeId)) {
        throw new Error(
          `Duplicate programme ID found: ${programmeId}`
        );
      }

      seenProgrammeIds.add(programmeId);

     // Some official JAMB records have no programme title.
// Preserve them with NULL rather than inventing a title.
const title = nullableText(p.title);

      const status = String(p.status || "").trim();

      if (!["Approved", "Pending"].includes(status)) {
        throw new Error(
          `Unexpected JAMB status "${status}" for programme ${programmeId}.`
        );
      }

      const courseId = nullableNumber(p.course);

      batch.push([
        programmeId,
        jambInstitutionId,
        institutionUuid,
        courseId && courseId > 0 ? courseId : null,
        title,
        nullableText(p.department),
        nullableText(p.code),
        nullableNumber(p.affiliate_institution),
        nullableNumber(p.category),
        status,
        nullableText(p.subjects),
        nullableText(p.utme_requirements),
        nullableText(p.de_requirements),
        nullableText(p.caps_code),
        nullableText(p.remarks),
        nullableText(p.duration),
        nullableText(p.mode_of_study),
        nullableText(p.accreditation),
        nullableText(p.accreditation_years),
        nullableText(p.year_of_commencement),
        JSON.stringify(p),
        "JAMB IBASS",
        `https://ibass-api.jamb.gov.ng/api/ibass/institution/programmes/${jambInstitutionId}`,
        null,
        new Date()
      ]);

      totalProcessed++;

      if (batch.length >= BATCH_SIZE) {
        await importBatch(batch);
        totalBatches++;
        batch = [];

        if (totalBatches % 10 === 0) {
          console.log(
            `Imported ${totalProcessed} programmes...`
          );
        }
      }
    }

    if ((fileIndex + 1) % 100 === 0) {
      console.log(
        `Processed ${fileIndex + 1}/${files.length} institutions.`
      );
    }
  }

  // Import the remaining records.
  if (batch.length > 0) {
    await importBatch(batch);
    totalBatches++;
  }

  if (totalProcessed !== EXPECTED_PROGRAMMES) {
    throw new Error(
      `Expected ${EXPECTED_PROGRAMMES} programmes; processed ${totalProcessed}.`
    );
  }

  // ------------------------------------------------
  // 5. FINAL DATABASE VERIFICATION
  // ------------------------------------------------

  const verification = await pool.query(`
    SELECT
      COUNT(*)::integer AS total_programmes,
      COUNT(DISTINCT jamb_programme_id)::integer AS unique_programmes,
      COUNT(*) FILTER (
        WHERE jamb_status = 'Approved'
      )::integer AS approved_programmes,
      COUNT(*) FILTER (
        WHERE jamb_status = 'Pending'
      )::integer AS pending_programmes,
      COUNT(*) FILTER (
        WHERE jamb_course_id IS NULL
      )::integer AS programmes_without_course_id,
      COUNT(*) FILTER (
        WHERE utme_subjects IS NULL
        OR TRIM(utme_subjects) = ''
      )::integer AS missing_utme_subjects,
      COUNT(*) FILTER (
        WHERE olevel_requirements_html IS NULL
        OR TRIM(olevel_requirements_html) = ''
      )::integer AS missing_olevel_requirements
    FROM public.jamb_programmes
  `);

  console.log("\nIMPORT COMPLETED");
  console.log("================");
  console.log("Processed records:", totalProcessed);
  console.log("Batches committed:", totalBatches);
  console.log("\nDATABASE VERIFICATION:");
  console.table(verification.rows);

  const databaseTotal = verification.rows[0].total_programmes;

  if (databaseTotal !== EXPECTED_PROGRAMMES) {
    throw new Error(
      `Database contains ${databaseTotal} records instead of ${EXPECTED_PROGRAMMES}.`
    );
  }

  console.log(
    "\nSUCCESS: All 31,464 programme records are in the database."
  );
}

main()
  .catch(error => {
    console.error("\nIMPORT FAILED:");
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
