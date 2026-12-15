
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(
  process.cwd(),
  "data",
  "jamb-programmes",
  "by-institution"
);

const programmeIds = new Map();
let total = 0;
let duplicateCount = 0;

for (const file of fs.readdirSync(DIR).filter(f => f.endsWith(".json"))) {
  const saved = JSON.parse(
    fs.readFileSync(path.join(DIR, file), "utf8")
  );

  for (const p of saved.programmes) {
    total++;

    const id = String(p.id);

    if (programmeIds.has(id)) {
      duplicateCount++;

      if (duplicateCount <= 30) {
        console.log("DUPLICATE:", {
          programme_id: id,
          first_institution: programmeIds.get(id),
          second_institution: saved.institution_name,
          title: p.title
        });
      }
    } else {
      programmeIds.set(id, saved.institution_name);
    }
  }
}

console.log("\nPROGRAMME ID VALIDATION");
console.log("=======================");
console.log("Total programme records:", total);
console.log("Unique programme IDs:", programmeIds.size);
console.log("Duplicate occurrences:", duplicateCount);

console.log(
  duplicateCount === 0
    ? "\nRESULT: ALL PROGRAMME IDs ARE UNIQUE"
    : "\nRESULT: DUPLICATES FOUND — REVIEW REQUIRED"
);
