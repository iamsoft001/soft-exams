
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), "data");

const rawPath = path.join(DATA_DIR, "jamb-institutions-raw.json");
const existingPath = path.join(DATA_DIR, "existing-institutions.json");

const reportPath = path.join(DATA_DIR, "jamb-institution-matching-report.json");

function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}


function extractRecords(data, possibleKeys = []) {
  if (Array.isArray(data)) {
    // Handle Supabase JSON output wrapped in an outer array.
    for (const item of data) {
      if (item && typeof item === "object") {
        for (const key of possibleKeys) {
          if (Array.isArray(item[key])) {
            return item[key];
          }
        }
      }
    }

    return data;
  }

  for (const key of possibleKeys) {
    if (Array.isArray(data?.[key])) {
      return data[key];
    }
  }

  if (data?.data && Array.isArray(data.data.data)) {
    return data.data.data;
  }

  throw new Error("Could not identify the records array in a JSON file.");
}


function normalizeName(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function groupByName(records, getName) {
  const groups = new Map();

  for (const record of records) {
    const key = normalizeName(getName(record));

    if (!key) continue;

    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }

  return groups;
}

function main() {
  const rawData = readJson(rawPath);
  const existingData = readJson(existingPath);

  const jambRecords = extractRecords(rawData, ["institutions"]);
  const existingRecords = extractRecords(existingData, ["institutions"]);

  const jambGroups = groupByName(jambRecords, r => r.title);
  const existingGroups = groupByName(existingRecords, r => r.name);

  const matched = [];
  const unmatchedExisting = [];
  const newOfficialRecords = [];

  // Match existing records to official records by normalized name.
  for (const [nameKey, existingGroup] of existingGroups) {
    const officialGroup = jambGroups.get(nameKey) || [];

    const sortedExisting = [...existingGroup].sort((a, b) =>
      String(a.id).localeCompare(String(b.id))
    );

    const sortedOfficial = [...officialGroup].sort(
      (a, b) => Number(a.id) - Number(b.id)
    );

    const matchCount = Math.min(
      sortedExisting.length,
      sortedOfficial.length
    );

    for (let i = 0; i < matchCount; i++) {
      matched.push({
        existing_uuid: sortedExisting[i].id,
        existing_name: sortedExisting[i].name,
        jamb_institution_id: sortedOfficial[i].id,
        official_name: sortedOfficial[i].title,
        official_type: sortedOfficial[i].inst_type,
        official_category: sortedOfficial[i].inst_category
      });
    }

    for (let i = matchCount; i < sortedExisting.length; i++) {
      unmatchedExisting.push(sortedExisting[i]);
    }
  }

  // Official records not matched to an existing UUID will be new imports.
  const matchedJambIds = new Set(
    matched.map(record => String(record.jamb_institution_id))
  );

  for (const record of jambRecords) {
    if (!matchedJambIds.has(String(record.id))) {
      newOfficialRecords.push(record);
    }
  }

  // Identify repeated official institution names.
  const duplicateOfficialNames = [];

  for (const [name, records] of jambGroups) {
    if (records.length > 1) {
      duplicateOfficialNames.push({
        normalized_name: name,
        count: records.length,
        records: records.map(r => ({
          jamb_institution_id: r.id,
          title: r.title,
          inst_type: r.inst_type,
          inst_category: r.inst_category,
          ownership: r.ownership,
          state: r.state,
          caps_code: r.caps_code,
          daps_code: r.daps_code
        }))
      });
    }
  }

  const report = {
    generated_at: new Date().toISOString(),

    summary: {
      official_jamb_records: jambRecords.length,
      existing_database_records: existingRecords.length,
      exact_name_matches: matched.length,
      unmatched_existing_records: unmatchedExisting.length,
      new_official_records: newOfficialRecords.length,
      duplicate_official_name_groups: duplicateOfficialNames.length
    },

    matched_existing_records: matched,
    unmatched_existing_records: unmatchedExisting,
    new_official_records: newOfficialRecords,
    duplicate_official_names: duplicateOfficialNames
  };

  fs.writeFileSync(
    reportPath,
    JSON.stringify(report, null, 2),
    "utf8"
  );

  console.log("\n===== JAMB INSTITUTION MATCHING REPORT =====\n");

  console.log("Official JAMB records:", jambRecords.length);
  console.log("Existing database records:", existingRecords.length);
  console.log("Exact name matches:", matched.length);
  console.log("Unmatched existing records:", unmatchedExisting.length);
  console.log("New official records:", newOfficialRecords.length);
  console.log("Duplicate official name groups:", duplicateOfficialNames.length);

  console.log("\nReport saved to:");
  console.log(reportPath);

  console.log("\nNo database changes were made.");
}

try {
  main();
} catch (error) {
  console.error("\nMATCHING FAILED:");
  console.error(error.message);
  process.exitCode = 1;
}
