// Read one photographed sheet with both readers and write what each returned.
//
//   node eval/read-real.js eval/real/sheet-real-a.png eval/real/sheet-real-a
//
// Writes <prefix>-reader-a.json, <prefix>-reader-b.json and <prefix>-read.json
// with the rows, the columns, the per-cell agreement and every failure. The
// photo prompt is used, so the readers are told this is a real register and not
// to guess an unreadable cell.

import fs from "node:fs";
import path from "node:path";
import { readSheetWithParseRetry, readerConfig, readersAvailable, Budget } from "../src/readers/index.js";
import { compareSheets, summarise } from "../src/agree.js";
import { extractionPrompt } from "../src/readers/prompt.js";

const [imagePath, prefix] = process.argv.slice(2);
if (!imagePath || !prefix) {
  console.error("usage: node eval/read-real.js <image> <out-prefix>");
  process.exit(2);
}

const config = readerConfig();
const available = readersAvailable(config);
if (!available.both) {
  console.error("Both reader keys are needed.");
  process.exit(2);
}

const imageBase64 = fs.readFileSync(imagePath).toString("base64");
const mimeType = /\.png$/i.test(imagePath) ? "image/png" : "image/jpeg";
const budget = new Budget(Number(process.env.READER_REQUEST_BUDGET || 40));
const started = Date.now();
// A real register is a long answer, and a long answer is where a model
// sometimes returns JSON that does not parse. The same retry the benchmark uses
// applies here, so one bad attempt does not throw away a sheet.
const runs = await readSheetWithParseRetry({
  imageBase64, mimeType, prompt: extractionPrompt({ photo: true }), config, budget
});

const out = {};
for (const reader of ["a", "b"]) {
  const run = runs[reader];
  const file = `${prefix}-reader-${reader}.json`;
  if (run.status === "ok") {
    fs.writeFileSync(file, JSON.stringify(run.response, null, 1));
  }
  out[reader] = {
    status: run.status,
    model: run.model,
    error: run.error || null,
    rows: run.response ? run.response.rows.length : 0,
    components: run.response ? run.response.components.map((c) => c.header_text || c.key) : [],
    file: run.status === "ok" ? file : null
  };
}

let agreement = null;
if (runs.a.status === "ok" && runs.b.status === "ok") {
  const pairs = compareSheets(runs.a.response, runs.b.response);
  const s = summarise(pairs);
  agreement = {
    cells: pairs.length,
    agreed: s.agreed,
    disagree: s.disagree,
    other: pairs.length - s.agreed - s.disagree
  };
}

const summary = {
  image: path.basename(imagePath),
  parse_attempts: runs.parse_attempts,
  seconds: Number(((Date.now() - started) / 1000).toFixed(1)),
  readers: out,
  agreement
};
fs.writeFileSync(`${prefix}-read.json`, JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));
