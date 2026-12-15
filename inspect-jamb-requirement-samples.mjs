
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(
  process.cwd(),
  "data",
  "jamb-programmes",
  "by-institution"
);

const missingSamples = [];
const completeSamples = [];

const LIMIT = 8;

const files = fs.readdirSync(DIR)
  .filter(file => file.endsWith(".json"));

let total = 0;
let missingCount = 0;
let completeCount = 0;

for (const file of files) {
  const saved = JSON.parse(
    fs.readFileSync(path.join(DIR, file), "utf8")
  );

  for (const p of saved.programmes) {
    total++;

    const hasSubjects =
      Boolean(String(p.subjects || "").trim());

    const hasOlevel =
      Boolean(String(p.utme_requirements || "").trim());

    const sample = {
      institution: saved.institution_name,
      institution_id: p.institution,
      programme_id: p.id,
      course_id: p.course,
      title: p.title,
      department: p.department,
      category: p.category,
      status: p.status,
      subjects: p.subjects,
      olevel_requirements: p.utme_requirements,
      direct_entry_requirements: p.de_requirements
    };

    if (!hasSubjects || !hasOlevel) {
      missingCount++;

      if (missingSamples.length < LIMIT) {
        missingSamples.push(sample);
      }
    } else {
      completeCount++;

      if (completeSamples.length < LIMIT) {
        completeSamples.push(sample);
      }
    }

    if (
      missingSamples.length >= LIMIT &&
      completeSamples.length >= LIMIT
    ) {
      // Continue scanning to calculate accurate totals.
    }
  }
}

console.log("\nREQUIREMENT SAMPLE INSPECTION");
console.log("=============================");
console.log("Total programmes:", total);
console.log("Records missing subjects or O'Level:", missingCount);
console.log("Records with both:", completeCount);

console.log("\nSAMPLES WITH MISSING REQUIREMENTS");
console.log("---------------------------------");
console.dir(missingSamples, { depth: null });

console.log("\nSAMPLES WITH COMPLETE REQUIREMENTS");
console.log("----------------------------------");
console.dir(completeSamples, { depth: null });
