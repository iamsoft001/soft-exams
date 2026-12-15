
import fs from 'node:fs/promises';

const records = JSON.parse(
  await fs.readFile('data/jamb-institutions-raw.json', 'utf8')
);

const groups = {};

for (const item of records) {
  const name = item.title.trim().toUpperCase();

  if (!groups[name]) groups[name] = [];
  groups[name].push(item);
}

const duplicates = Object.entries(groups)
  .filter(([name, items]) => items.length > 1);

console.log('DUPLICATE NAME GROUPS:', duplicates.length);

for (const [name, items] of duplicates) {
  console.log('\n================================');
  console.log('NAME:', name);

  for (const item of items) {
    console.log({
      id: item.id,
      inst_type: item.inst_type,
      inst_category: item.inst_category,
      ownership: item.ownership,
      state: item.state,
      caps_code: item.caps_code,
      daps_code: item.daps_code,
      original_daps_name: item.original_daps_name
    });
  }
}
