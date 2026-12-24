// Benchmark harness. Two stub readers stand in for the two vision models until
// API keys exist: they read the generated truth and inject seeded errors, so the
// agreement, reconciliation and validation paths are exercised end to end. The
// numbers here are NOT a model benchmark and the README says so.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compareSheets, summarise } from "../src/agree.js";
import { reconcile, metrics } from "../src/match.js";
import { checkArithmetic, checkRanges, checkCopyError } from "../src/validate.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TRUTH_DIR = path.join(ROOT, "eval", "truth");
const OUT_DIR = path.join(ROOT, "eval", "results");

const CONFUSIONS = [[1, 7], [7, 1], [4, 9], [9, 4], [5, 6], [6, 5], [3, 8], [8, 3]];

// Deterministic per cell, so both readers make the same mistake on the same
// cells: that is a common-mode error, and it is what agreement cannot catch.
function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function readerFromTruth(sheet, { seed, errorRate, nameNoise, sharedBias = 0 }) {
  const r = rng(seed);
  const components = sheet.components.map((c) => ({
    key: c.key, header_text: c.label, max_marks: c.max
  }));
  const rows = sheet.rows.map((row) => {
    const marks = {};
    for (const c of sheet.components) {
      const truth = row.marks[c.key];
      let value = truth;
      let dash = (row.absent || []).includes(c.key);
      let blank = (row.blank || []).includes(c.key);
      if (typeof truth === "number" && r() < errorRate) {
        const pair = CONFUSIONS[Math.floor(r() * CONFUSIONS.length)];
        value = truth === pair[0] ? pair[1] : truth;
      }
      if (typeof truth === "number" && r() < errorRate * 0.3) {
        // a crossed-out cell read as its old value
        const old = (row.crossedOut || {})[c.key];
        if (typeof old === "number") value = old;
      }
      // a shared bias: both readers make the same mistake, which is the case no
      // agreement rule can catch. It exists in the harness so it is measured.
      let biased = false;
      if (typeof truth === "number" && sharedBias > 0 &&
          hash01(String(row.admNo) + "|" + c.key) < sharedBias) {
        value = Math.max(0, truth - 1);
        biased = true;
      }
      marks[c.key] = {
        value: typeof value === "number" ? value : null,
        confidence: value === truth || biased ? 0.97 : 0.62,
        raw: String(value ?? ""),
        dash,
        blank,
        crossed_out: Boolean((row.crossedOut || {})[c.key])
      };
    }
    let name = row.name;
    if (r() < nameNoise) name = name.split(" ")[0];
    return {
      adm_no: { value: row.admNo, confidence: 0.98 },
      student_name: { value: name, confidence: 0.9 },
      marks,
      crossed_out: false,
      illegible: false,
      _max: Object.fromEntries(sheet.components.map((c) => [c.key, c.max]))
    };
  });
  return {
    header: sheet.header,
    components,
    rows,
    sheet_totals: Object.fromEntries(sheet.rows.map((r) => [String(r.admNo), {
      total_fa: r.printedTotals ? r.printedTotals.totalFA : null,
      written_test: r.printedTotals ? r.printedTotals.writtenTest : null,
      total: r.printedTotals ? r.printedTotals.total : null
    }])),
    sheet_confidence: 0.9,
    warnings: []
  };
}

function truthField(sheet) {
  const out = new Map();
  for (const row of sheet.rows) {
    const cells = {};
    for (const c of sheet.components) {
      cells[c.key] = (row.absent || []).includes(c.key) ? "absent"
        : (row.blank || []).includes(c.key) ? "blank"
        : row.marks[c.key];
    }
    out.set(String(row.admNo), cells);
  }
  return out;
}

function rosterFromTruth(sheet, extra) {
  const roster = sheet.rows
    .filter((r) => !String(r.admNo).startsWith("99"))
    .map((r, i) => ({ admissionNo: String(r.admNo), rollNo: String(i + 1), name: r.name }));
  for (const e of extra) roster.push(e);
  return roster;
}

const files = fs.readdirSync(TRUTH_DIR).filter((f) => f.endsWith(".json")).sort();
const results = { sheets: [], totals: {} };
let fieldCells = 0, aRight = 0, bRight = 0, agreedCells = 0, disagreed = 0,
    commonMode = 0, wrongCommitted = 0, caughtWrong = 0, wrongTotal = 0,
    matchedAll = 0, correctMatch = 0, falseAuto = 0, ambiguous = 0,
    arithmeticCaught = 0, arithmeticExpected = 0, falseArithmetic = 0,
    copyCaught = 0, copyExpected = 0;

for (const f of files) {
  const sheet = JSON.parse(fs.readFileSync(path.join(TRUTH_DIR, f), "utf8"));
  const readerA = readerFromTruth(sheet, { seed: 1000 + sheet.seed, errorRate: 0.05, nameNoise: 0.05, sharedBias: 0.02 });
  const readerB = readerFromTruth(sheet, { seed: 7000 + sheet.seed, errorRate: 0.07, nameNoise: 0.05, sharedBias: 0.02 });
  const truth = truthField(sheet);
  const pairs = compareSheets(readerA, readerB);
  const summary = summarise(pairs);

  let sField = 0, sARight = 0, sBRight = 0, sCommon = 0, sWrong = 0, sCaught = 0;
  for (const p of pairs) {
    const t = truth.get(String(p.admNo)) || {};
    for (const [comp, cell] of Object.entries(p.cells)) {
      sField += 1;
      const tv = t[comp];
      const aVal = cell.a;
      const bVal = cell.b;
      if (aVal === tv) sARight += 1;
      if (bVal === tv) sBRight += 1;
      const agreed = cell.status === "agreed";
      if (agreed) {
        if (cell.value === tv) { /* fine */ }
        else { sCommon += 1; sWrong += 1; }
      } else if (cell.status === "disagree" || cell.status === "low_confidence" || cell.status === "range_fail") {
        if (aVal !== tv || bVal !== tv) sCaught += 1;
      }
    }
    if (p.cells && Object.values(p.cells).some((c) => c.status !== "agreed" && c.status !== "absent" && c.status !== "blank")) {
      // one row with anything unresolved needs a human
    }
  }

  // the arithmetic gate: if the agreed components do not add up to the sheet's
  // own printed total, the row goes to a human instead of committing
  let gatedWrong = 0, gatedRows = 0;
  for (const p of pairs) {
    const t = truth.get(String(p.admNo)) || {};
    const printed = readerA.sheet_totals[String(p.admNo)];
    let sum = 0, hasAll = true, rowWrong = false;
    for (const [comp, cell] of Object.entries(p.cells)) {
      if (cell.status === "agreed") {
        sum += cell.value;
        if (cell.value !== t[comp]) rowWrong = true;
      } else if (cell.status !== "absent" && cell.status !== "blank") {
        hasAll = false;
      }
    }
    const mismatch = hasAll && printed && typeof printed.total_fa === "number" &&
      printed.total_fa !== sum;
    if (mismatch) gatedRows += 1;
    if (rowWrong && !mismatch) gatedWrong += 1;
  }
  if (!results.gated) results.gated = { rows_gated: 0, rows_still_wrong: 0 };
  results.gated.rows_gated += gatedRows;
  results.gated.rows_still_wrong += gatedWrong;

  // validation over the sheet's own rows
  let sheetArithmeticExpected = 0, sheetArithmeticCaught = 0;
  for (const row of sheet.rows) {
    const flags = [...checkArithmetic(row, sheet.components), ...checkRanges(row, sheet.components)];
    const truthSum = sheet.components
      .map((c) => row.marks[c.key]).filter((v) => typeof v === "number")
      .reduce((a, v) => a + v, 0);
    const printedWrong = typeof row.printedTotals?.totalFA === "number" &&
      row.printedTotals.totalFA !== truthSum;
    if (printedWrong) {
      sheetArithmeticExpected += 1;
      if (flags.some((x) => x.kind === "arithmetic_mismatch")) sheetArithmeticCaught += 1;
    } else if (flags.some((x) => x.kind === "arithmetic_mismatch")) {
      falseArithmetic += 1;
    }
  }

  // copy error: a deliberately flat column appears when every row shares a value
  for (const c of sheet.components) {
    const flag = checkCopyError(sheet.rows, c.key, { minRows: 6 });
    const values = sheet.rows.map((r) => r.marks[c.key]).filter((v) => typeof v === "number");
    const flat = values.length >= 6 && new Set(values).size === 1;
    if (flat) { copyExpected += 1; if (flag) copyCaught += 1; }
  }

  const roster = rosterFromTruth(sheet, [
    { admissionNo: "9001", rollNo: "90", name: "Ira Menon" },
    { admissionNo: "9004", rollNo: "91", name: "Neel Kapoor" }
  ]);
  const sheetRows = sheet.rows.map((r, i) => ({
    index: i, admNo: String(r.admNo), rollNo: "", name: r.name
  }));
  const rec = reconcile(sheetRows, roster);
  const m = metrics(rec.decisions, rec.unmatchedRoster, roster, truth);

  fieldCells += sField; aRight += sARight; bRight += sBRight;
  agreedCells += summary.agreed; disagreed += summary.disagree;
  commonMode += sCommon; wrongCommitted += sWrong; caughtWrong += sCaught;
  wrongTotal += sWrong;
  matchedAll += m.matched; correctMatch += Math.round(m.match_precision * m.matched);
  falseAuto += Math.round(m.false_auto_match_rate * m.matched);
  ambiguous += m.ambiguous;
  arithmeticExpected += sheetArithmeticExpected; arithmeticCaught += sheetArithmeticCaught;

  results.sheets.push({
    sheetId: sheet.sheetId,
    components: sheet.components.length,
    rows: sheet.rows.length,
    cells: sField,
    readerA_exact: Number((sARight / sField).toFixed(3)),
    readerB_exact: Number((sBRight / sField).toFixed(3)),
    agreement: Number((summary.agreed / sField).toFixed(3)),
    disagreement: Number((summary.disagree / sField).toFixed(3)),
    common_mode_errors: sCommon,
    caught_for_review: sCaught,
    arithmetic_expected: sheetArithmeticExpected,
    arithmetic_caught: sheetArithmeticCaught,
    match_precision: m.match_precision,
    false_auto_match_rate: m.false_auto_match_rate,
    ambiguous: m.ambiguous,
    name_variant_matches: m.name_variant_matches
  });
}

results.totals = {
  cells: fieldCells,
  readerA_field_exact: Number((aRight / fieldCells).toFixed(4)),
  readerB_field_exact: Number((bRight / fieldCells).toFixed(4)),
  agreement_rate: Number((agreedCells / fieldCells).toFixed(4)),
  disagreement_rate: Number((disagreed / fieldCells).toFixed(4)),
  common_mode_errors: commonMode,
  wrong_committed: wrongCommitted,
  catch_rate: Number((caughtWrong / Math.max(1, caughtWrong + wrongTotal)).toFixed(3)),
  match_precision: Number((correctMatch / Math.max(1, matchedAll)).toFixed(4)),
  false_auto_match_rate: Number((falseAuto / Math.max(1, matchedAll)).toFixed(4)),
  ambiguous_rows: ambiguous,
  arithmetic_catch_rate: Number((arithmeticCaught / Math.max(1, arithmeticExpected)).toFixed(3)),
  false_arithmetic_flags: falseArithmetic,
  copy_error_detection: Number((copyCaught / Math.max(1, copyExpected)).toFixed(3)),
  readers: "stub readers over generated truth, not live models",
  arithmetic_gate: results.gated
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "bench.json"), JSON.stringify(results, null, 1));

console.log("sheet   comps rows  A_exact B_exact agree  disagree cmErr  match  falseAuto");
for (const s of results.sheets) {
  console.log(
    s.sheetId.padEnd(8),
    String(s.components).padStart(3),
    String(s.rows).padStart(5),
    s.readerA_exact.toFixed(3).padStart(8),
    s.readerB_exact.toFixed(3).padStart(7),
    s.agreement.toFixed(3).padStart(6),
    s.disagreement.toFixed(3).padStart(8),
    String(s.common_mode_errors).padStart(5),
    s.match_precision.toFixed(3).padStart(7),
    String(s.false_auto_match_rate).padStart(9)
  );
}
console.log("\ntotals", JSON.stringify(results.totals, null, 1));
