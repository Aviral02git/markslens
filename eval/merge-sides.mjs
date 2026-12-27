// Join the two crop reads of one page into a single reader answer.
//
//   node eval/merge-sides.mjs <page-id> <reader-label>
//
// Columns: the crop that read the most columns is the master list, and every
// other crop's header is matched to the best master column by similarity, so a
// header cut off at a crop edge ("SPATIAL RELATIONSH") lands in the column it
// belongs to instead of opening a new one.
//
// Rows: joined by admission number, then by normalised name. A row that still
// does not join is kept as its own row and shows up as a row the two crops
// disagree about, which is a fact about the read, not something to paper over.

import fs from "node:fs";
import { canonicalLabel, normLabel } from "../src/fill-first.js";

const [pid, label] = process.argv.slice(2);
const dir = new URL("./real/", import.meta.url).pathname;

const sides = ["L", "R"]
  .map((s) => {
    try { return JSON.parse(fs.readFileSync(`${dir}sheet-real-${pid}-split-${label}-${s}.json`)); }
    catch { return null; }
  })
  .filter(Boolean);
if (!sides.length) { console.error("no crop reads for", pid, label); process.exit(2); }

const flat = (t) => canonicalLabel(String(t || "").replace(/\(\s*\d+\s*\)/g, " "));

function distance(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

function score(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.startsWith(b) || b.startsWith(a)) return 0.95;
  return Math.max(0, 1 - distance(a, b) / Math.max(a.length, b.length));
}

const columns = [];
// Every crop's headers go in, and a near-duplicate keeps the fuller text, so a
// header the crop cut short never wins over the whole one.
for (const resp of sides) {
  for (const c of resp.components) {
    const name = flat(c.header_text);
    if (!name) continue;
    const text = String(c.header_text || "").trim();
    const twin = columns.find((x) => score(x.name, name) > 0.55);
    if (twin) {
      if (text.length > twin.header_text.length) { twin.header_text = text; twin.name = name; }
      continue;
    }
    columns.push({ name, header_text: text, max_marks: c.max_marks || 5 });
  }
}

function columnFor(text) {
  const name = flat(text);
  if (!name) return null;
  let best = null, bestScore = 0.55;
  for (const col of columns) {
    const s = score(col.name, name);
    if (s > bestScore) { best = col; bestScore = s; }
  }
  return best;
}

const rows = new Map();
const byName = new Map();
for (const resp of sides) {
  const map = new Map();
  for (const c of resp.components) {
    const col = columnFor(c.header_text);
    if (col) map.set(c.key, col.name);
  }
  for (const row of resp.rows) {
    const adm = String((row.adm_no && row.adm_no.value) || "").trim();
    const name = String((row.student_name && row.student_name.value) || "").trim();
    const nameKey = normLabel(name);
    let key = adm || `name:${nameKey}`;
    if (!adm) {
      // A crop row with no admission number joins an admission row when the name
      // is the same person: exact first, then a slip of one or two letters.
      if (byName.has(nameKey)) key = byName.get(nameKey);
      else {
        for (const [otherKey, otherName] of byName) {
          if (!otherKey.startsWith("name:") && distance(nameKey, otherName) <= 2) { key = otherKey; break; }
        }
      }
    }
    const cur = rows.get(key) || { adm_no: { value: adm || null, confidence: 1 },
      student_name: { value: name, confidence: 1 }, marks: {} };
    if (!cur.adm_no.value && adm) cur.adm_no.value = adm;
    if (!cur.student_name.value && name) cur.student_name.value = name;
    if (nameKey) byName.set(nameKey, key);
    for (const [ck, cell] of Object.entries(row.marks || {})) {
      const col = map.get(ck);
      if (!col) continue;
      const has = cur.marks[col];
      const hasValue = has && has.value !== null && has.value !== undefined;
      const bringsValue = cell && cell.value !== null && cell.value !== undefined;
      if (!has || (!hasValue && bringsValue)) cur.marks[col] = cell;
    }
    rows.set(key, cur);
  }
}

const merged = {
  header: { session: "", subject: "", section: "" },
  components: columns.map((c, i) => ({ key: `c${i + 1}`, header_text: c.header_text, max_marks: c.max_marks })),
  rows: [...rows.values()]
};
// rekey marks to the component keys the rest of the pipeline expects
const nameToKey = new Map(columns.map((c, i) => [c.name, `c${i + 1}`]));
for (const row of merged.rows) {
  const marks = {};
  for (const [name, cell] of Object.entries(row.marks)) {
    const k = nameToKey.get(name);
    if (k) marks[k] = cell;
  }
  row.marks = marks;
}
fs.writeFileSync(`${dir}sheet-real-${pid}-split-${label}.json`, JSON.stringify(merged, null, 1));
const filled = merged.rows.reduce((n, r) => n + Object.values(r.marks)
  .filter((c) => c && c.value !== null && c.value !== undefined).length, 0);
console.log(JSON.stringify({ rows: merged.rows.length,
  columns: merged.components.map((c) => c.header_text), cellsWithValue: filled }));
