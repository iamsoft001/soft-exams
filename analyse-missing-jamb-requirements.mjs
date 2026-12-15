
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(
  process.cwd(),
  "data",
  "jamb-programmes",
  "by-institution"
);

const groups = new Map();
const samples = [];

let totalMissing = 0;
let missingWithCourseId = 0;
let missingWithoutCourseId = 0;

for (const file of fs.readdirSync(DIR).filter(f => f.endsWith(".json"))) {
  const saved = JSON.parse(
    fs.readFileSync(path.join(DIR, file), "utf8")
  );

  for (const p of saved.programmes) {
    const missingSubjects = !String(p.subjects || "").trim();
    const missingOlevel = !String(p.utme_requirements || "").trim();

    if (!missingSubjects && !missingOlevel) continue;

    totalMissing++;

    if (Number(p.course) === 0) {
      missingWithoutCourseId++;
    } else {
      missingWithCourseId++;
    }

    const key = [
      p.category ?? "Missing",
      p.department || "Missing",
      p.status || "Missing"
    ].join(" | ");

    groups.set(key, (groups.get(key) || 0) + 1);

    if (samples.length < 30) {
      samples.push({
        institution: saved.institution_name,
        programme_id: p.id,
        course_id: p.course,
        title: p.title,
        department: p.department,
        category: p.category,
        status: p.status
      });
    }
  }
}

const breakdown = [...groups.entries()]
  .map(([group, count]) => ({ group, count }))
  .sort((a, b) => b.count - a.count);

console.log("\nMISSING REQUIREMENTS ANALYSIS");
console.log("=============================");
console.log("Total affected programmes:", totalMissing);
console.log("With JAMB course ID:", missingWithCourseId);
console.log("Without JAMB course ID (zero):", missingWithoutCourseId);

console.log("\nBREAKDOWN BY CATEGORY, DEPARTMENT AND STATUS");
console.table(breakdown.slice(0, 60));

console.log("\nSAMPLE RECORDS");
console.table(samples);

const output = path.join(
  process.cwd(),
  "data",
  "jamb-missing-requirements-analysis.json"
);

fs.writeFileSync(
  output,
  JSON.stringify({
    total_missing: totalMissing,
    missing_with_course_id: missingWithCourseId,
    missing_without_course_id: missingWithoutCourseId,
    breakdown,
    samples
  }, null, 2)
);

console.log("\nFull analysis saved to:", output);
