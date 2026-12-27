// Join the two crop reads of one page into a single reader answer.
//
//   node eval/merge-sides.mjs <page-id> <reader-label>
//
// Rows are joined by admission number, then by name. Columns are joined by their
// canonical header, with a prefix and edit-distance fallback so a header cut off
// at a crop edge still lands in the column it belongs to. Known gaps: a truncated
// header can still win its own column ("SPATIAL RELATIONSH" beside "SPATIAL
// RELATIONSHIP"), and a row whose admission number differs between the two crops
// stays as two rows rather than one.
import fs from "node:fs";
import { canonicalLabel, normLabel } from "/workspace/markslens/src/fill-first.js";
const [pid, label] = process.argv.slice(2);
const dir = "/workspace/markslens/eval/real";
const sides = ["L", "R"].map((s) => {
  try { return JSON.parse(fs.readFileSync(`${dir}/sheet-real-${pid}-split-${label}-${s}.json`)); } catch { return null; }
}).filter(Boolean);
const colKey = (t) => canonicalLabel(String(t || "").replace(/\(\s*\d+\s*\)/g, " "));
const comps = [];
function findCol(text) {
  const k = colKey(text);
  if (!k) return null;
  let hit = comps.find((c) => c.k === k);
  if (hit) return hit;
  hit = comps.find((c) => c.k.length >= 6 && k.length >= 6 && (c.k.startsWith(k) || k.startsWith(c.k)));
  if (hit) return hit;
  const near = (a, b) => {
    const m = a.length, n = b.length;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i += 1) {
      const cur = [i];
      for (let j = 1; j <= n; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  };
  hit = comps.find((c) => near(c.k, k) <= 3);
  if (hit) return hit;
  const made = { k, key: `k${comps.length + 1}`, header_text: String(text || "").trim(), max_marks: 5 };
  comps.push(made);
  return made;
}
const rows = new Map();
for (const resp of sides) {
  const map = new Map();
  for (const c of resp.components) {
    const col = findCol(c.header_text);
    if (col) map.set(c.key, col.key);
  }
  for (const row of resp.rows) {
    const adm = String((row.adm_no && row.adm_no.value) || "").trim();
    const name = String((row.student_name && row.student_name.value) || "").trim();
    let key = adm || "name:" + normLabel(name);
    if (!adm) {
      for (const [k, v] of rows) if (v.student_name.value && normLabel(v.student_name.value) === normLabel(name)) { key = k; break; }
    }
    const cur = rows.get(key) || { adm_no: { value: adm || null, confidence: 1 },
      student_name: { value: name, confidence: 1 }, marks: {} };
    if (!cur.student_name.value && name) cur.student_name.value = name;
    if (!cur.adm_no.value && adm) cur.adm_no.value = adm;
    for (const [ck, cell] of Object.entries(row.marks || {})) {
      const nk = map.get(ck);
      if (!nk) continue;
      const has = cur.marks[nk];
      const val = cell && cell.value !== null && cell.value !== undefined;
      if (!has || (!(has.value !== null && has.value !== undefined) && val)) cur.marks[nk] = cell;
    }
    rows.set(key, cur);
  }
}
const merged = { header: { session: "", subject: "", section: "" },
  components: comps.map(({ k, ...rest }) => rest), rows: [...rows.values()] };
fs.writeFileSync(`${dir}/sheet-real-${pid}-split-${label}.json`, JSON.stringify(merged, null, 1));
const cells = merged.rows.reduce((n, r) => n + Object.values(r.marks).filter((c) => c && c.value !== null && c.value !== undefined).length, 0);
console.log(JSON.stringify({ rows: merged.rows.length, columns: merged.components.map((c) => c.header_text), cellsWithValue: cells }));
