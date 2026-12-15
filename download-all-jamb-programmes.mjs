
import fs from "node:fs";
import path from "node:path";

const API_BASE =
  "https://ibass-api.jamb.gov.ng/api/ibass/institution/programmes";

const DATA_DIR = path.join(process.cwd(), "data");
const RAW_FILE = path.join(DATA_DIR, "jamb-institutions-raw.json");

const OUTPUT_DIR = path.join(
  DATA_DIR,
  "jamb-programmes",
  "by-institution"
);

const REPORT_FILE = path.join(
  DATA_DIR,
  "jamb-programme-download-report.json"
);

const REQUEST_DELAY_MS = 500;
const MAX_RETRIES = 3;

const headers = {
  "Accept": "application/json, text/plain, */*",
  "Content-Type": "application/json",
  "Origin": "https://ibass.jamb.gov.ng",
  "Referer": "https://ibass.jamb.gov.ng/"
};

const wait = (ms) =>
  new Promise(resolve => setTimeout(resolve, ms));

function saveJson(filePath, data) {
  const temporaryPath = `${filePath}.tmp`;

  fs.writeFileSync(
    temporaryPath,
    JSON.stringify(data, null, 2),
    "utf8"
  );

  fs.renameSync(temporaryPath, filePath);
}

function loadJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;

  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

async function fetchPage(institutionId, page) {
  const url = `${API_BASE}/${institutionId}?page=${page}`;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ course_search: "" }),
        signal: AbortSignal.timeout(45000)
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const result = await response.json();

      if (!result.status || !result.data) {
        throw new Error(result.message || "Unexpected API response.");
      }

      if (!Array.isArray(result.data.data)) {
        throw new Error("Programme list is missing from the response.");
      }

      return result.data;

    } catch (error) {
      console.log(
        `  Page ${page}, attempt ${attempt}: ${error.message}`
      );

      if (attempt === MAX_RETRIES) {
        throw error;
      }

      await wait(attempt * 3000);
    }
  }
}

async function downloadInstitution(institution) {
  const institutionId = Number(institution.id);

  if (!Number.isInteger(institutionId)) {
    throw new Error("Institution has an invalid JAMB ID.");
  }

  const outputFile = path.join(
    OUTPUT_DIR,
    `${institutionId}.json`
  );

  // Download page 1 first.
  const firstPage = await fetchPage(institutionId, 1);

  const lastPage = Math.max(
    1,
    Number(firstPage.last_page) || 1
  );

  const totalReported = Number(firstPage.total) || 0;

  let programmes = [...firstPage.data];

  // Download all remaining pages.
  for (let page = 2; page <= lastPage; page++) {
    await wait(REQUEST_DELAY_MS);

    const result = await fetchPage(institutionId, page);

    programmes.push(...result.data);
  }

  const status =
    programmes.length === 0
      ? "no_programmes"
      : "downloaded";

  const output = {
    source: "JAMB IBASS official API",
    institution_id: institutionId,
    institution_name: institution.title,
    institution_record: institution,
    downloaded_at: new Date().toISOString(),
    download_status: status,
    total_reported_by_jamb: totalReported,
    total_downloaded: programmes.length,
    total_pages: lastPage,
    count_matches: programmes.length === totalReported,
    programmes
  };

  saveJson(outputFile, output);

  return output;
}

async function main() {
  if (!fs.existsSync(RAW_FILE)) {
    throw new Error(
      `Institution source file not found: ${RAW_FILE}`
    );
  }

  const institutions = JSON.parse(
    fs.readFileSync(RAW_FILE, "utf8")
  );

  if (!Array.isArray(institutions)) {
    throw new Error(
      "The institution source file must contain a JSON array."
    );
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const report = loadJson(REPORT_FILE, {
    started_at: new Date().toISOString(),
    total_institutions: institutions.length,
    completed: [],
    no_programmes: [],
    failed: [],
    total_programmes_downloaded: 0
  });

  const completedIds = new Set(
    report.completed.map(Number)
  );

  // Also recognise valid files from an earlier interrupted run.
  let skipped = 0;
  let newlyCompleted = 0;

  console.log("JAMB PROGRAMME CATALOGUE DOWNLOAD");
  console.log("--------------------------------");
  console.log("Institutions found:", institutions.length);
  console.log("Previously completed:", completedIds.size);
  console.log("Output folder:", OUTPUT_DIR);
  console.log("--------------------------------\n");

  for (let index = 0; index < institutions.length; index++) {
    const institution = institutions[index];
    const institutionId = Number(institution.id);

    const outputFile = path.join(
      OUTPUT_DIR,
      `${institutionId}.json`
    );

    if (completedIds.has(institutionId)) {
      skipped++;
      continue;
    }

    // Resume safely if the output file already exists.
    if (fs.existsSync(outputFile)) {
      try {
        const saved = JSON.parse(
          fs.readFileSync(outputFile, "utf8")
        );

        if (
          saved.institution_id === institutionId &&
          ["downloaded", "no_programmes"].includes(
            saved.download_status
          )
        ) {
          completedIds.add(institutionId);
          report.completed.push(institutionId);

          if (saved.download_status === "no_programmes") {
            report.no_programmes.push(institutionId);
          }

          report.total_programmes_downloaded =
            Number(report.total_programmes_downloaded || 0) +
            Number(saved.total_downloaded || 0);

          saveJson(REPORT_FILE, report);
          skipped++;
          continue;
        }
      } catch {
        // Invalid or incomplete file: download it again.
      }
    }

    const position = index + 1;

    console.log(
      `[${position}/${institutions.length}] ` +
      `${institution.title} (JAMB ID: ${institutionId})`
    );

    try {
      const result = await downloadInstitution(institution);

      completedIds.add(institutionId);
      report.completed.push(institutionId);

      if (result.download_status === "no_programmes") {
        report.no_programmes.push(institutionId);
      }

      report.total_programmes_downloaded =
        Number(report.total_programmes_downloaded || 0) +
        result.total_downloaded;

      newlyCompleted++;

      console.log(
        `  ${result.total_downloaded} programmes downloaded ` +
        `(${result.total_pages} page(s)).`
      );

      if (!result.count_matches) {
        console.log(
          `  WARNING: JAMB reported ${result.total_reported_by_jamb}, ` +
          `but ${result.total_downloaded} were downloaded.`
        );
      }

    } catch (error) {
      report.failed = report.failed.filter(
        item => Number(item.institution_id) !== institutionId
      );

      report.failed.push({
        institution_id: institutionId,
        institution_name: institution.title,
        error: error.message,
        failed_at: new Date().toISOString()
      });

      console.log(`  FAILED: ${error.message}`);
    }

    // Save progress after every institution.
    report.updated_at = new Date().toISOString();
    saveJson(REPORT_FILE, report);

    await wait(REQUEST_DELAY_MS);
  }

  report.finished_at = new Date().toISOString();
  report.successful_institutions = report.completed.length;
  report.failed_institutions = report.failed.length;
  report.institutions_without_programmes =
    report.no_programmes.length;

  saveJson(REPORT_FILE, report);

  console.log("\n================================");
  console.log("DOWNLOAD SESSION COMPLETED");
  console.log("================================");
  console.log("Total institutions:", institutions.length);
  console.log("Completed this session:", newlyCompleted);
  console.log("Skipped / already completed:", skipped);
  console.log("Successfully downloaded:", report.completed.length);
  console.log("Without programmes:", report.no_programmes.length);
  console.log("Failed:", report.failed.length);
  console.log(
    "Total programmes downloaded:",
    report.total_programmes_downloaded
  );
  console.log("\nProgress report:", REPORT_FILE);
  console.log("Programme files:", OUTPUT_DIR);

  if (report.failed.length > 0) {
    console.log(
      "\nYou can run this same script again to retry failed institutions."
    );
  }
}

main().catch(error => {
  console.error("\nDOWNLOAD STOPPED:", error.message);
  process.exitCode = 1;
});
