
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), "data");

const RAW_FILE = path.join(
  DATA_DIR,
  "jamb-institutions-raw.json"
);

const REPORT_FILE = path.join(
  DATA_DIR,
  "jamb-programme-download-report.json"
);

const PROGRAMME_DIR = path.join(
  DATA_DIR,
  "jamb-programmes",
  "by-institution"
);

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function formatMB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

function main() {
  const institutions = readJson(RAW_FILE);
  const report = readJson(REPORT_FILE);

  const completedIds = new Set(
    (report.completed || []).map(Number)
  );

  const failed = report.failed || [];

  let filesFound = 0;
  let validFiles = 0;
  let corruptedFiles = 0;
  let missingFiles = 0;
  let institutionIdMismatches = 0;
  let programmeCountMismatches = 0;
  let countWarnings = 0;
  let noProgrammeFiles = 0;
  let totalProgrammes = 0;
  let totalBytes = 0;

  const missing = [];
  const corrupted = [];
  const mismatches = [];

  const files = new Set(
    fs.readdirSync(PROGRAMME_DIR)
      .filter(name => name.endsWith(".json"))
  );

  for (const institution of institutions) {
    const id = Number(institution.id);
    const filename = `${id}.json`;
    const filePath = path.join(PROGRAMME_DIR, filename);

    if (!fs.existsSync(filePath)) {
      missingFiles++;
      missing.push({
        id,
        name: institution.title
      });
      continue;
    }

    filesFound++;

    try {
      const saved = readJson(filePath);
      const stats = fs.statSync(filePath);

      totalBytes += stats.size;

      if (Number(saved.institution_id) !== id) {
        institutionIdMismatches++;
        mismatches.push(`${id}: institution ID mismatch`);
        continue;
      }

      if (!Array.isArray(saved.programmes)) {
        throw new Error("Programmes is not an array");
      }

      if (
        Number(saved.total_downloaded) !==
        saved.programmes.length
      ) {
        programmeCountMismatches++;
        mismatches.push(`${id}: programme count mismatch`);
      }

      if (saved.count_matches === false) {
        countWarnings++;
      }

      if (saved.programmes.length === 0) {
        noProgrammeFiles++;
      }

      totalProgrammes += saved.programmes.length;
      validFiles++;

    } catch (error) {
      corruptedFiles++;
      corrupted.push({
        id,
        error: error.message
      });
    }
  }

  const completedButFailed = failed.filter(
    item => completedIds.has(Number(item.institution_id))
  );

  const activeFailures = failed.filter(
    item => !completedIds.has(Number(item.institution_id))
  );

  console.log("\nJAMB PROGRAMME CATALOGUE VALIDATION");
  console.log("====================================");
  console.log("Institutions in source:", institutions.length);
  console.log("Files found:", filesFound);
  console.log("Valid files:", validFiles);
  console.log("Missing files:", missingFiles);
  console.log("Corrupted files:", corruptedFiles);
  console.log("Institution ID mismatches:", institutionIdMismatches);
  console.log("Programme count mismatches:", programmeCountMismatches);
  console.log("JAMB reported count warnings:", countWarnings);
  console.log("Institutions with no programmes:", noProgrammeFiles);
  console.log("Total programmes in files:", totalProgrammes);
  console.log("Programme report total:", report.total_programmes_downloaded);
  console.log("Total JSON storage:", formatMB(totalBytes));
  console.log("Extra JSON files:", files.size - institutions.length);

  console.log("\nFAILURE REPORT CHECK");
  console.log("--------------------");
  console.log("Old failure records:", failed.length);
  console.log("Already completed but still marked failed:", completedButFailed.length);
  console.log("Outstanding failures:", activeFailures.length);

  if (missing.length) {
    console.log("\nMISSING FILES:");
    console.table(missing);
  }

  if (corrupted.length) {
    console.log("\nCORRUPTED FILES:");
    console.table(corrupted);
  }

  if (mismatches.length) {
    console.log("\nDATA MISMATCHES:");
    console.log(mismatches.slice(0, 30).join("\n"));
  }

  const passed =
    missingFiles === 0 &&
    corruptedFiles === 0 &&
    institutionIdMismatches === 0 &&
    programmeCountMismatches === 0 &&
    totalProgrammes === Number(report.total_programmes_downloaded) &&
    activeFailures.length === 0;

  console.log("\n====================================");
  console.log(
    passed
      ? "RESULT: VALIDATION PASSED"
      : "RESULT: CHECKS NEED ATTENTION"
  );
  console.log("====================================");
}

main();
