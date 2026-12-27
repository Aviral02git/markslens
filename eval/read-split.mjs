// Read a photographed page as two overlapping vertical crops instead of one
// full page. A phone photo of a wide register loses a row or a column when the
// whole page goes to the model at once; each crop carries the admission and name
// columns so the two can be joined by admission number.
//
//   node eval/read-split.mjs <page-id> <model> <reader-label>
//
// Reads /tmp/split/<page-id>-L.png and -R.png, which are made by cutting the
// prepared page at 0..62% and 30..100% of its width. Known gap: a column header
// cut off at a crop edge ("SPATIAL RELATIONSH") is still treated as its own
// column by the merge, which needs the fuzzy column match finishing.
import fs from "node:fs";
import { readWithGemini, extractionPrompt } from "/workspace/markslens/src/readers/index.js";
import { canonicalLabel, normLabel } from "/workspace/markslens/src/fill-first.js";

const [pid, model, label] = process.argv.slice(2);
const base = extractionPrompt({ photo: true });
const extra = "\n\nThis image is one vertical part of a wider page: only the columns inside this crop are visible. " +
  "Read every row you can see, and for each column give its header text exactly as printed. " +
  "Do not invent a column that is cut off at the edge, and do not skip a row because a cell is empty.";

function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, ""); }
function colKey(text) { return canonicalLabel(String(text || "").replace(/\(\s*\d+\s*\)/g, " ")); }

const parts = [];
for (const side of ["L", "R"]) {
  const path = `/tmp/split/${pid}-${side}.png`;
  const b64 = fs.readFileSync(path).toString("base64");
  const r = await readWithGemini({
    imageBase64: b64, mimeType: "image/png", prompt: base + extra,
    apiKey: process.env.GEMINI_API_KEY, model, thinkingBudget: 0,
    timeoutMs: 45000, retries: 0, reader: label
  });
  console.log(JSON.stringify({ side, status: r.status, model: r.model,
    rows: r.response ? r.response.rows.length : 0, cols: r.response ? r.response.components.length : 0,
    error: (r.error || "").slice(0, 100) }));
  if (r.status === "ok") {
    parts.push({ side, response: r.response });
    fs.writeFileSync(`/workspace/markslens/eval/real/sheet-real-${pid}-split-${label}-${side}.json`, JSON.stringify(r.response, null, 1));
  }
}

// merge: rows by admission number, else by name; columns by their header text
const rows = new Map();
const comps = new Map();
for (const { side, response } of parts) {
  const labelOf = new Map(response.components.map((c, i) => [c.key, c.header_text || `col${i}`]));
  for (const c of response.components) {
    const text = (c.header_text || "").trim();
    if (!text) continue;
    const ck = colKey(text);
    if (ck && !comps.has(ck)) comps.set(ck, { key: `k${comps.size + 1}`, header_text: text, max_marks: c.max_marks || 5 });
  }
  for (const row of response.rows) {
    const adm = String((row.adm_no && row.adm_no.value) || "").trim();
    const name = String((row.student_name && row.student_name.value) || "").trim();
    const key = adm || "name:" + normLabel(name);
    const cur = rows.get(key) || { adm_no: { value: adm || null, confidence: 1 },
      student_name: { value: name, confidence: 1 }, marks: {} };
    if (!cur.student_name.value && name) cur.student_name.value = name;
    for (const [ck, cell] of Object.entries(row.marks || {})) {
      const text = labelOf.get(ck);
      if (!text) continue;
      const canon = comps.get(colKey(text));
      if (!canon) continue;
      if (cur.marks[canon.key] === undefined || (cell && cell.value !== null && cell.value !== undefined)) {
        cur.marks[canon.key] = cell;
      }
    }
    rows.set(key, cur);
  }
}
const merged = { header: { session: "", subject: "", section: "" },
  components: [...comps.values()], rows: [...rows.values()] };
fs.writeFileSync(`/workspace/markslens/eval/real/sheet-real-${pid}-split-${label}.json`, JSON.stringify(merged, null, 1));
console.log(JSON.stringify({ merged: true, rows: merged.rows.length, columns: merged.components.length,
  headers: merged.components.map((c) => c.header_text) }));
