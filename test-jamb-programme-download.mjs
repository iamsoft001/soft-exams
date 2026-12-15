
import fs from "node:fs";
import path from "node:path";

const institutionId = 18;
const baseUrl = `https://ibass-api.jamb.gov.ng/api/ibass/institution/programmes/${institutionId}`;

const headers = {
  "Accept": "application/json, text/plain, */*",
  "Content-Type": "application/json",
  "Origin": "https://ibass.jamb.gov.ng",
  "Referer": "https://ibass.jamb.gov.ng/"
};

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function fetchPage(page) {
  const url = `${baseUrl}?page=${page}`;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      console.log(`Downloading institution ${institutionId}, page ${page}...`);

      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ course_search: "" })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const result = await response.json();

      if (!result.status || !result.data?.data) {
        throw new Error("Unexpected API response structure.");
      }

      return result.data;
    } catch (error) {
      console.log(`Attempt ${attempt} failed: ${error.message}`);

      if (attempt === 3) throw error;

      await wait(2000);
    }
  }
}

async function main() {
  const firstPage = await fetchPage(1);

  const lastPage = firstPage.last_page;
  const total = firstPage.total;

  let programmes = [...firstPage.data];

  for (let page = 2; page <= lastPage; page++) {
    await wait(700);

    const result = await fetchPage(page);
    programmes.push(...result.data);
  }

  const output = {
    institution_id: institutionId,
    downloaded_at: new Date().toISOString(),
    total_reported_by_jamb: total,
    total_downloaded: programmes.length,
    total_pages: lastPage,
    programmes
  };

  const folder = path.join(process.cwd(), "data");
  fs.mkdirSync(folder, { recursive: true });

  const outputPath = path.join(
    folder,
    `jamb-institution-programmes-${institutionId}.json`
  );

  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));

  console.log("\nDOWNLOAD COMPLETED");
  console.log("Institution ID:", institutionId);
  console.log("Pages:", lastPage);
  console.log("Programmes reported:", total);
  console.log("Programmes downloaded:", programmes.length);
  console.log("Saved to:", outputPath);

  if (programmes.length !== total) {
    console.log("WARNING: Downloaded count does not match JAMB's total.");
  }
}

main().catch(error => {
  console.error("\nDOWNLOAD FAILED:", error.message);
  process.exitCode = 1;
});
