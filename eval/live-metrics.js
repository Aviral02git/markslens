// Downstream metrics for a live run.
//
// eval/bench.js measures the whole pipeline with stub readers. This module
// measures the same things from the readings the live models actually returned,
// so the README can report one set of numbers with one meaning.
//
// The validation rows (arithmetic catch rate, false arithmetic flags, copy
// error detection) do not involve a reader at all: they run over the sheet's own
// rows, which are the same sheets either way. They are computed here so the
// table is complete, and the doc says which rows depend on a reader.

import { reconcile, metrics } from "../src/match.js";
import { checkArithmetic, checkRanges, checkCopyError } from "../src/validate.js";

export function truthField(sheet) {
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

export function rosterFromTruth(sheet) {
  const roster = sheet.rows
    .filter((r) => !String(r.admNo).startsWith("99"))
    .map((r, i) => ({ admissionNo: String(r.admNo), rollNo: String(i + 1), name: r.name }));
  roster.push({ admissionNo: "9001", rollNo: "90", name: "Ira Menon" });
  roster.push({ admissionNo: "9004", rollNo: "91", name: "Neel Kapoor" });
  return roster;
}

// cells: the per-cell records eval/bench-live.js already builds
// ({ admNo, component, truth, a, b, status, agreed_value, a_correct, b_correct })
export function sheetMetrics(sheet, runs, cells) {
  let field = 0, aRight = 0, bRight = 0, common = 0, caught = 0, wrong = 0;
  for (const c of cells) {
    field += 1;
    if (c.a_correct) aRight += 1;
    if (c.b_correct) bRight += 1;
    if (c.status === "agreed") {
      if (!c.a_correct) { common += 1; wrong += 1; }
    } else if (c.status === "disagree" || c.status === "low_confidence" || c.status === "range_fail") {
      if (!c.a_correct || !c.b_correct) caught += 1;
    }
  }

  // the arithmetic gate over the agreed cells, using the sheet's own printed
  // Total FA as reader A read it
  const printed = (runs.a && runs.a.response && runs.a.response.sheet_totals) || {};
  const byRow = new Map();
  for (const c of cells) {
    if (!byRow.has(c.admNo)) byRow.set(c.admNo, []);
    byRow.get(c.admNo).push(c);
  }
  let rowsGated = 0, rowsStillWrong = 0;
  for (const [admNo, rowCells] of byRow) {
    let sum = 0, hasAll = true, rowWrong = false;
    for (const c of rowCells) {
      if (c.status === "agreed") {
        sum += typeof c.agreed_value === "number" ? c.agreed_value : 0;
        if (!c.a_correct) rowWrong = true;
      } else if (c.status !== "absent" && c.status !== "blank" && c.status !== "missing") {
        hasAll = false;
      }
    }
    const printedTotal = printed[String(admNo)] ? printed[String(admNo)].total_fa : null;
    const mismatch = hasAll && typeof printedTotal === "number" && printedTotal !== sum;
    if (mismatch) rowsGated += 1;
    if (rowWrong && !mismatch) rowsStillWrong += 1;
  }

  // reconciliation, from the names and admission numbers reader A returned
  let matchPrecision = 1, falseAuto = 0, ambiguous = 0, matched = 0;
  if (runs.a && runs.a.status === "ok" && runs.a.response && Array.isArray(runs.a.response.rows)) {
    const roster = rosterFromTruth(sheet);
    const sheetRows = runs.a.response.rows.map((r, i) => ({
      index: i,
      admNo: String((r.adm_no || {}).value || ""),
      rollNo: "",
      name: String((r.student_name || {}).value || "")
    }));
    const rec = reconcile(sheetRows, roster);
    const m = metrics(rec.decisions, rec.unmatchedRoster, roster, truthField(sheet));
    matched = m.matched;
    matchPrecision = m.match_precision;
    falseAuto = Math.round(m.false_auto_match_rate * m.matched);
    ambiguous = m.ambiguous;
  }

  // validation over the sheet's own rows, independent of any reader
  let arithmeticExpected = 0, arithmeticCaught = 0, falseArithmetic = 0;
  for (const row of sheet.rows) {
    const flags = [...checkArithmetic(row, sheet.components), ...checkRanges(row, sheet.components)];
    const truthSum = sheet.components
      .map((c) => row.marks[c.key]).filter((v) => typeof v === "number")
      .reduce((a, v) => a + v, 0);
    const printedWrong = typeof row.printedTotals?.totalFA === "number" &&
      row.printedTotals.totalFA !== truthSum;
    if (printedWrong) {
      arithmeticExpected += 1;
      if (flags.some((x) => x.kind === "arithmetic_mismatch")) arithmeticCaught += 1;
    } else if (flags.some((x) => x.kind === "arithmetic_mismatch")) {
      falseArithmetic += 1;
    }
  }

  let copyExpected = 0, copyCaught = 0;
  for (const c of sheet.components) {
    const flag = checkCopyError(sheet.rows, c.key, { minRows: 6 });
    const values = sheet.rows.map((r) => r.marks[c.key]).filter((v) => typeof v === "number");
    const flat = values.length >= 6 && new Set(values).size === 1;
    if (flat) { copyExpected += 1; if (flag) copyCaught += 1; }
  }

  return {
    field_cells: field,
    a_right: aRight,
    b_right: bRight,
    common_mode_errors: common,
    wrong_committed: wrong,
    caught_for_review: caught,
    arithmetic_gate: { rows_gated: rowsGated, rows_still_wrong: rowsStillWrong },
    matched,
    match_precision: matchPrecision,
    false_auto_matches: falseAuto,
    ambiguous_rows: ambiguous,
    arithmetic_expected: arithmeticExpected,
    arithmetic_caught: arithmeticCaught,
    false_arithmetic_flags: falseArithmetic,
    copy_expected: copyExpected,
    copy_caught: copyCaught
  };
}

// Roll the per-sheet downstream numbers up the way eval/bench.js does.
export function totalsFrom(perSheet) {
  const ds = perSheet.map((s) => s.downstream).filter(Boolean);
  const sum = (k) => ds.reduce((n, d) => n + (d[k] || 0), 0);
  const field = sum("field_cells");
  const common = sum("common_mode_errors");
  const wrong = sum("wrong_committed");
  const caught = sum("caught_for_review");
  const matched = sum("matched");
  const falseAuto = sum("false_auto_matches");
  const arithExpected = sum("arithmetic_expected");
  const arithCaught = sum("arithmetic_caught");
  const copyExpected = sum("copy_expected");
  const copyCaught = sum("copy_caught");
  const pct = (n, d) => (d ? Number((n / d).toFixed(4)) : 0);
  return {
    cells: field,
    readerA_field_exact: pct(sum("a_right"), field),
    readerB_field_exact: pct(sum("b_right"), field),
    common_mode_errors: common,
    wrong_committed: wrong,
    catch_rate: Number((caught / Math.max(1, caught + wrong)).toFixed(3)),
    match_precision: pct(Math.round(ds.reduce((n, d) => n + (d.match_precision * d.matched), 0)), matched),
    false_auto_match_rate: pct(falseAuto, matched),
    ambiguous_rows: sum("ambiguous_rows"),
    arithmetic_catch_rate: Number((arithCaught / Math.max(1, arithExpected)).toFixed(3)),
    false_arithmetic_flags: sum("false_arithmetic_flags"),
    copy_error_detection: Number((copyCaught / Math.max(1, copyExpected)).toFixed(3)),
    arithmetic_gate: {
      rows_gated: ds.reduce((n, d) => n + d.arithmetic_gate.rows_gated, 0),
      rows_still_wrong: ds.reduce((n, d) => n + d.arithmetic_gate.rows_still_wrong, 0)
    }
  };
}
