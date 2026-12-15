
import fs from 'node:fs/promises';

const BASE_URL = 'https://ibass-api.jamb.gov.ng/api/ibass/institutions?page=';

const HEADERS = {
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  'Content-Type': 'application/json',
  'Origin': 'https://ibass.jamb.gov.ng',
  'Referer': 'https://ibass.jamb.gov.ng/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/158.0.0.0 Safari/537.36'
};

const REQUEST_BODY = JSON.stringify({
  inst_type: null,
  inst_category: null,
  inst_search: ''
});

async function getPage(page) {
  const response = await fetch(`${BASE_URL}${page}`, {
    method: 'POST',
    headers: HEADERS,
    body: REQUEST_BODY
  });

  const text = await response.text();

  if (!response.ok) {
    throw new Error(`Page ${page}: HTTP ${response.status} - ${text.slice(0, 500)}`);
  }

  const json = JSON.parse(text);

  if (!json.status || !json.data || !Array.isArray(json.data.data)) {
    throw new Error(`Unexpected response on page ${page}: ${text.slice(0, 500)}`);
  }

  return json.data;
}

async function main() {
  console.log('Connecting to JAMB IBASS...');

  const firstPage = await getPage(1);

  const lastPage = firstPage.last_page;
  const expectedTotal = firstPage.total;

  console.log(`Total pages: ${lastPage}`);
  console.log(`Expected institutions: ${expectedTotal}`);

  let institutions = [...firstPage.data];

  for (let page = 2; page <= lastPage; page++) {
    let success = false;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        console.log(`Downloading page ${page}/${lastPage}...`);

        const result = await getPage(page);
        institutions.push(...result.data);

        success = true;
        break;
      } catch (error) {
        console.log(`Attempt ${attempt} failed: ${error.message}`);

        if (attempt < 3) {
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }
    }

    if (!success) {
      throw new Error(`Could not download page ${page}.`);
    }

    await new Promise(resolve => setTimeout(resolve, 300));
  }

  if (institutions.length !== expectedTotal) {
    throw new Error(
      `Expected ${expectedTotal} records but received ${institutions.length}.`
    );
  }

  await fs.mkdir('data', { recursive: true });

  await fs.writeFile(
    'data/jamb-institutions-raw.json',
    JSON.stringify(institutions, null, 2),
    'utf8'
  );

  console.log('\nDOWNLOAD COMPLETED SUCCESSFULLY!');
  console.log(`Total institutions saved: ${institutions.length}`);
  console.log('File: data/jamb-institutions-raw.json');
}

main().catch(error => {
  console.error('\nDownload failed:', error.message);
  process.exitCode = 1;
});
