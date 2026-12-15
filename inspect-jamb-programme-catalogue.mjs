
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(
  process.cwd(),
  "data",
  "jamb-programmes",
  "by-institution"
);

const OUTPUT = path.join(
  process.cwd(),
  "data",
  "jamb-programme-catalogue-audit.json"
);

const files = fs.readdirSync(DIR)
  .filter(file => file.endsWith(".json"));

const fields = {};
const statuses = {};
const categories = {};
const titles = new Map();

let total = 0;
let missingSubjects = 0;
let missingOlevel = 0;
let missingDirectEntry = 0;
let missingCourseId = 0;
let missingProgrammeId = 0;
let missingCapsCode = 0;
let approved = 0;

for (const file of files) {
  const saved = JSON.parse(
    fs.readFileSync(path.join(DIR, file), "utf8")
  );

  for (const p of saved.programmes) {
    total++;

    for (const key of Object.keys(p)) {
      fields[key] = (fields[key] || 0) + 1;
    }

    const title = String(p.title || "").trim();

    if (title) {
      titles.set(title, (titles.get(title) || 0) + 1);
    }

    const status = String(p.status || "Missing");
    statuses[status] = (statuses[status] || 0) + 1;

    const category = String(p.category ?? "Missing");
    categories[category] = (categories[category] || 0) + 1;

    if (!p.subjects || !String(p.subjects).trim()) {
      missingSubjects++;
    }

    if (!p.utme_requirements ||
        !String(p.utme_requirements).trim()) {
      missingOlevel++;
    }

    if (!p.de_requirements ||
        !String(p.de_requirements).trim()) {
      missingDirectEntry++;
    }

    if (p.course == null) missingCourseId++;
    if (p.id == null) missingProgrammeId++;
    if (!p.caps_code) missingCapsCode++;

    if (status.toLowerCase() === "approved") {
      approved++;
    }
  }
}

const uniqueTitles = [...titles.entries()]
  .sort((a, b) => b[1] - a[1]);

const audit = {
  audited_at: new Date().toISOString(),
  institution_files: files.length,
  total_programmes: total,
  unique_programme_titles: titles.size,
  approved_programmes: approved,
  missing_fields: {
    subjects: missingSubjects,
    olevel_requirements: missingOlevel,
    direct_entry_requirements: missingDirectEntry,
    course_id: missingCourseId,
    programme_id: missingProgrammeId,
    caps_code: missingCapsCode
  },
  field_coverage: fields,
  approval_statuses: statuses,
  categories,
  most_common_titles: uniqueTitles.slice(0, 50),
  sample_programmes: []
};

// Keep five sample records for later inspection.
for (const file of files.slice(0, 5)) {
  const saved = JSON.parse(
    fs.readFileSync(path.join(DIR, file), "utf8")
  );

  audit.sample_programmes.push(
    ...saved.programmes.slice(0, 2)
  );
}

fs.writeFileSync(
  OUTPUT,
  JSON.stringify(audit, null, 2),
  "utf8"
);

console.log("\nJAMB PROGRAMME DATA AUDIT");
console.log("=========================");
console.log("Institution files:", files.length);
console.log("Total programmes:", total);
console.log("Unique programme titles:", titles.size);
console.log("Approved programmes:", approved);

console.log("\nMISSING DATA");
console.table(audit.missing_fields);

console.log("\nAPPROVAL STATUS");
console.table(statuses);

console.log("\nPROGRAMME CATEGORIES");
console.table(categories);

console.log("\nMOST COMMON COURSE TITLES");
console.table(uniqueTitles.slice(0, 20).map(
  ([title, count]) => ({ title, count })
));

console.log("\nFIELD COVERAGE");
console.table(fields);

console.log("\nAudit saved to:", OUTPUT);
