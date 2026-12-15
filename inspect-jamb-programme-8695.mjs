
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(
  process.cwd(),
  "data",
  "jamb-programmes",
  "by-institution"
);

let found = false;

for (const file of fs.readdirSync(DIR).filter(f => f.endsWith(".json"))) {
  const saved = JSON.parse(
    fs.readFileSync(path.join(DIR, file), "utf8")
  );

  const programme = saved.programmes.find(
    p => Number(p.id) === 8695
  );

  if (programme) {
    found = true;

    console.log("\nPROGRAMME 8695 FOUND");
    console.log("====================");
    console.log("Institution:", saved.institution_name);
    console.log("Institution ID:", saved.institution_id);
    console.log("Complete programme record:");
    console.log(JSON.stringify(programme, null, 2));

    break;
  }
}

if (!found) {
  console.log("Programme 8695 was not found.");
}
