// Unit tests for the pure modules. The DOM path is covered by test/harness.html.
import assert from "node:assert/strict";
import { compareCell, compareSheets } from "../src/agree.js";
import { planFill, summariseFill } from "../src/fill-first.js";
import { reconcile } from "../src/match.js";
import { checkArithmetic, checkRanges, checkCopyError, compareWithExisting } from "../src/validate.js";
import { validateResponse } from "../src/contract.js";

let pass = 0;
const failures = [];
function test(name, fn) {
  try { fn(); pass += 1; console.log("PASS", name); }
  catch (err) { failures.push([name, err]); console.log("FAIL", name, "-", err.message); }
}

const comps = [{ key: "a", max: 5 }, { key: "b", max: 5 }, { key: "c", max: 5 }];

test("agreement commits when values match with confidence", () => {
  const r = compareCell({ value: 4, confidence: 0.97 }, { value: 4, confidence: 0.95 }, 5);
  assert.equal(r.status, "agreed");
  assert.equal(r.value, 4);
});

test("disagreement never picks the more confident reader", () => {
  const r = compareCell({ value: 7, confidence: 0.99 }, { value: 1, confidence: 0.55 }, 5);
  assert.equal(r.status, "disagree");
  assert.equal(r.value, null);
});

test("a dash from both readers is absent, not zero", () => {
  const r = compareCell({ value: null, confidence: 0.9, dash: true }, { value: null, confidence: 0.9, dash: true }, 5);
  assert.equal(r.status, "absent");
  assert.equal(r.value, null);
});

test("a blank from both readers is blank, not absent", () => {
  const r = compareCell({ value: null, confidence: 0.9, blank: true }, { value: null, confidence: 0.9, blank: true }, 5);
  assert.equal(r.status, "blank");
});

test("a low-confidence agreement is accepted, and says so in the record", () => {
  // Two readers landing on the same number is the signal; the stated confidence
  // on a photograph is not. Measured on four real register pages, every single
  // agreement came in below the old 0.92 floor while the values matched.
  const r = compareCell({ value: 4, confidence: 0.6 }, { value: 4, confidence: 0.9 }, 5);
  assert.equal(r.status, "agreed");
  assert.equal(r.low_confidence, true);
});

test("out of range is flagged, not clamped", () => {
  const r = compareCell({ value: 9, confidence: 0.99 }, { value: 9, confidence: 0.99 }, 5);
  assert.equal(r.status, "range_fail");
  assert.equal(r.value, 9);
});

test("spelling and case variants are one person when the roster holds one", () => {
  const roster = [{ admissionNo: "2290", rollNo: "1", name: "Ritika Singh" }];
  const out = reconcile([{ index: 0, admNo: "", name: "RITIKA" }], roster);
  assert.equal(out.decisions[0].status, "matched");
  assert.equal(out.decisions[0].method, "name_variant");
});

test("two candidates stay ambiguous, with both shown", () => {
  const roster = [
    { admissionNo: "2290", rollNo: "1", name: "Ritika Singh" },
    { admissionNo: "2293", rollNo: "2", name: "Ritika Sharma" }
  ];
  const out = reconcile([{ index: 0, admNo: "", name: "Ritika S." }], roster);
  assert.equal(out.decisions[0].exception, "ambiguous_name");
  assert.equal(out.decisions[0].candidates.length, 2);
});

test("admission number beats a name that points elsewhere", () => {
  const roster = [
    { admissionNo: "2290", rollNo: "1", name: "Ritika Singh" },
    { admissionNo: "2293", rollNo: "2", name: "Ritika Sharma" }
  ];
  const out = reconcile([{ index: 0, admNo: "2293", name: "Ritika Singh" }], roster);
  assert.equal(out.decisions[0].status, "matched");
  assert.equal(roster[out.decisions[0].rosterIndex].admissionNo, "2293");
});

test("a row that is not in the roster is left_school, not forced", () => {
  const roster = [{ admissionNo: "2290", rollNo: "1", name: "Ritika Singh" }];
  const out = reconcile([{ index: 0, admNo: "9911", name: "Sneha K." }], roster);
  assert.equal(out.decisions[0].exception, "left_school");
});

test("the same student twice on the sheet is a duplicate", () => {
  const roster = [{ admissionNo: "2290", rollNo: "1", name: "Ritika Singh" }];
  const out = reconcile([
    { index: 0, admNo: "2290", name: "Ritika Singh" },
    { index: 1, admNo: "2290", name: "Ritika Singh" }
  ], roster);
  assert.equal(out.decisions[0].status, "matched");
  assert.equal(out.decisions[1].exception, "duplicate");
});

test("roster rows nobody matched are reported", () => {
  const roster = [
    { admissionNo: "2290", rollNo: "1", name: "Ritika Singh" },
    { admissionNo: "2293", rollNo: "2", name: "Ritika Sharma" }
  ];
  const out = reconcile([{ index: 0, admNo: "2290", name: "Ritika Singh" }], roster);
  assert.equal(out.unmatchedRoster.length, 1);
});

test("a printed total that disagrees with the components is flagged", () => {
  const row = { marks: { a: 2, b: 3, c: 1 }, printedTotals: { totalFA: 9, writtenTest: 10, total: 19 } };
  const flags = checkArithmetic(row, comps);
  assert.equal(flags[0].kind, "arithmetic_mismatch");
  assert.equal(flags[0].componentsSum, 6);
  assert.equal(flags[0].printed, 9);
});

test("a correct printed total is not flagged", () => {
  const row = { marks: { a: 2, b: 3, c: 1 }, printedTotals: { totalFA: 6, writtenTest: 10, total: 16 } };
  assert.equal(checkArithmetic(row, comps).length, 0);
});

test("a mark above its column maximum is a range failure", () => {
  const row = { marks: { a: 7, b: 3, c: 1 }, absent: [], printedTotals: {} };
  const flags = checkRanges(row, comps);
  assert.equal(flags[0].kind, "range_fail");
});

test("a whole column with one value raises a copy warning, a varied column does not", () => {
  const flat = Array.from({ length: 8 }, () => ({ marks: { a: 4 } }));
  const varied = Array.from({ length: 8 }, (_, i) => ({ marks: { a: i % 5 } }));
  assert.equal(checkCopyError(flat, "a").kind, "copy_error");
  assert.equal(checkCopyError(varied, "a"), null);
});

test("a cell that already holds a different value is a change, not an overwrite", () => {
  assert.equal(compareWithExisting(4, 5).status, "already_filled");
  assert.equal(compareWithExisting(4, 4).status, "same");
  assert.equal(compareWithExisting("", 4).status, "empty");
});

test("the contract rejects a response without a section", () => {
  const bad = { header: { session: "2026-27", subject: "Mathematics" }, components: [], rows: [] };
  const res = validateResponse(bad);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("section")));
});

test("the contract accepts a well-formed response", () => {
  const good = {
    header: { session: "2026-27", subject: "Mathematics", section: "8-B" },
    components: [{ key: "a", header_text: "Conceptual Understanding", max_marks: 5 }],
    rows: [{ adm_no: { value: "2241", confidence: 0.99 },
      student_name: { value: "Faiz Rao", confidence: 0.9 },
      marks: { a: { value: 4, confidence: 0.95, raw: "4", dash: false, blank: false } } }]
  };
  const res = validateResponse(good, ["a"]);
  assert.equal(res.ok, true);
});

test("a row with no admission number is matched by name, not dropped", () => {
  const row = (adm, name, v) => ({
    adm_no: { value: adm }, student_name: { value: name },
    marks: { c1: { value: v, confidence: 1 } }
  });
  const A = { rows: [row("1", "A One", 4), row(null, "B Two", 5), row(null, "C Three", 3)] };
  const B = { rows: [row("1", "A One", 4), row(null, "B Two", 5), row(null, "C Three", 3)] };
  const pairs = compareSheets(A, B);
  assert.equal(pairs.length, 3);
  assert.equal(pairs[1].cells.c1.status, "agreed");
  assert.equal(pairs[2].cells.c1.status, "agreed");
});

test("a row only one reader saw is kept, and every cell of it is a disagreement", () => {
  const row = (adm, name, v) => ({
    adm_no: { value: adm }, student_name: { value: name },
    marks: { c1: { value: v, confidence: 1 } }
  });
  const A = { rows: [row("1", "A One", 4), row(null, "B Two", 5)] };
  const B = { rows: [row("1", "A One", 4)] };
  const pairs = compareSheets(A, B);
  assert.equal(pairs.length, 2);
  const onlyA = pairs.find((p) => p.nameA === "B Two");
  assert.ok(onlyA);
  assert.equal(onlyA.rowB, null);
  assert.equal(onlyA.cells.c1.status, "disagree");
});

const COMPONENTS = [{ key: "c1", label: "Conceptual Understanding" }, { key: "c2", label: "Spatial Reasoning" }];
const GRID = ["Conceptual Understanding", "Spatial Relationships"];

test("fill first writes an agreed cell and marks nothing", () => {
  const pairs = [{ admNo: "1", rowA: { marks: {} }, rowB: { marks: {} },
    cells: { c1: { status: "agreed", value: 4, a: 4, b: 4, confidence: 0.99 } } }];
  const plan = planFill({ pairs, components: COMPONENTS, gridLabels: GRID, readerStatus: { a: "ok", b: "ok" } });
  assert.equal(plan.writes.length, 1);
  assert.equal(plan.writes[0].componentLabel, "Conceptual Understanding");
  assert.equal(plan.checks.length, 0);
});

test("a disagreement is written from reader A and marked with both readings", () => {
  const pairs = [{ admNo: "1", rowA: { marks: {} }, rowB: { marks: {} },
    cells: { c1: { status: "disagree", value: null, a: 5, b: 4, confidence: 0.9 } } }];
  const plan = planFill({ pairs, components: COMPONENTS, gridLabels: GRID, readerStatus: { a: "ok", b: "ok" } });
  assert.equal(plan.writes[0].value, 5);
  assert.equal(plan.checks.length, 1);
  assert.match(plan.checks[0].reason, /A read 5 and B read 4/);
});

test("a crossed-out entry is never written, only marked", () => {
  const pairs = [{ admNo: "1", rowA: { marks: { c1: { crossed_out: true } } }, rowB: { marks: {} },
    cells: { c1: { status: "agreed", value: 3, a: 3, b: 3, confidence: 1 } } }];
  const plan = planFill({ pairs, components: COMPONENTS, gridLabels: GRID, readerStatus: { a: "ok", b: "ok" } });
  assert.equal(plan.writes.length, 0);
  assert.equal(plan.checks[0].kind, "crossed_out");
});

test("one reader down still fills the sheet, and marks every cell as one-reader", () => {
  const pairs = [{ admNo: "1", rowA: { marks: {} }, rowB: { marks: {} },
    cells: { c1: { status: "disagree", value: null, a: 5, b: null, confidence: 0 } } }];
  const plan = planFill({ pairs, components: COMPONENTS, gridLabels: GRID, readerStatus: { a: "ok", b: "failed" } });
  assert.equal(plan.writes.length, 1);
  assert.equal(plan.writes[0].value, 5);
  assert.equal(plan.checks[0].kind, "one_reader");
  assert.match(plan.checks[0].reason, /only one reader ran/);
});

test("a row with no admission number is marked, not written", () => {
  const pairs = [{ admNo: "", rowA: { marks: {} }, rowB: { marks: {} }, nameA: "Someone",
    cells: { c1: { status: "agreed", value: 4, a: 4, b: 4, confidence: 1 } } }];
  const plan = planFill({ pairs, components: COMPONENTS, gridLabels: GRID, readerStatus: { a: "ok", b: "ok" } });
  assert.equal(plan.writes.length, 0);
  assert.equal(plan.checks[0].kind, "no_adm");
});

test("a register header and a grid column with different words are the same column", () => {
  const pairs = [{ admNo: "1", rowA: { marks: {} }, rowB: { marks: {} },
    cells: { c2: { status: "agreed", value: 4, a: 4, b: 4, confidence: 1 } } }];
  const plan = planFill({ pairs, components: COMPONENTS, gridLabels: GRID, readerStatus: { a: "ok", b: "ok" } });
  assert.equal(plan.writes[0].componentLabel, "Spatial Relationships");
  assert.equal(plan.checks.length, 0);
});

test("a column the grid does not have is reported, never written", () => {
  const pairs = [{ admNo: "1", rowA: { marks: {} }, rowB: { marks: {} },
    cells: { c9: { status: "agreed", value: 4, a: 4, b: 4, confidence: 1 } } }];
  const plan = planFill({ pairs, components: [...COMPONENTS, { key: "c9", label: "Notebook" }], gridLabels: GRID, readerStatus: { a: "ok", b: "ok" } });
  assert.equal(plan.writes.length, 0);
  assert.equal(plan.checks[0].kind, "unmapped");
});

test("an agreed dash writes nothing and needs no check", () => {
  const pairs = [{ admNo: "1", rowA: { marks: {} }, rowB: { marks: {} },
    cells: { c1: { status: "absent", value: null, a: null, b: null, confidence: 1 } } }];
  const plan = planFill({ pairs, components: COMPONENTS, gridLabels: GRID, readerStatus: { a: "ok", b: "ok" } });
  assert.deepEqual(summariseFill(plan), { written: 0, needsCheck: 0, writtenAndChecked: 0, notWritten: 0 });
});

test("the roll number is never used to place a row in the roster", () => {
  const roster = [{ admissionNo: "1", rollNo: "1", name: "Asha Rao" },
                  { admissionNo: "2", rollNo: "2", name: "Bela Nair" }];
  const sheetRows = [{ index: 0, admNo: "", rollNo: "2", name: "Zoya Kapoor" }];
  const rec = reconcile(sheetRows, roster);
  const d = rec.decisions[0];
  const placed = d.status === "matched" && d.rosterIndex !== null ? roster[d.rosterIndex].name : null;
  assert.notEqual(placed, "Bela Nair");
});

test("an ambiguous name is not written and keeps both candidates in the reason", () => {
  const rowStatus = new Map([["1", { kind: "ambiguous_name",
    candidates: [{ name: "Asha Rao", admissionNo: "1" }, { name: "Asha Rawat", admissionNo: "2" }],
    reason: "two students in the roster could be this row: Asha Rao (1) or Asha Rawat (2); nothing was written for it" }]]);
  const pairs = [{ admNo: "1", rowA: { marks: {} }, rowB: { marks: {} },
    cells: { c1: { status: "agreed", value: 4, a: 4, b: 4, confidence: 1 } } }];
  const plan = planFill({ pairs, components: COMPONENTS, gridLabels: GRID, readerStatus: { a: "ok", b: "ok" }, rowStatus });
  assert.equal(plan.writes.length, 0);
  assert.equal(plan.checks.length, 1);
  assert.match(plan.checks[0].reason, /Asha Rao/);
  assert.equal(plan.checks[0].candidates.length, 2);
});

test("a row that is not in the roster keeps the numbers it carried", () => {
  const rowStatus = new Map([["9", { kind: "not_in_roster",
    reason: "this row is not in the roster on the page, so nothing was written for it" }]]);
  const pairs = [{ admNo: "9", nameA: "Zoya Kapoor", rowA: { marks: {} }, rowB: { marks: {} },
    cells: { c1: { status: "agreed", value: 4, a: 4, b: 4, confidence: 1 } } }];
  const plan = planFill({ pairs, components: COMPONENTS, gridLabels: GRID, readerStatus: { a: "ok", b: "ok" }, rowStatus });
  assert.equal(plan.writes.length, 0);
  assert.match(plan.checks[0].reason, /it carried Conceptual Understanding 4/);
});

test("a row with no admission number is written under the number the roster gave it", () => {
  const rowStatus = new Map([["name:zoyakapoor", { kind: "matched", rosterAdm: "77" }]]);
  const pairs = [{ admNo: "", nameA: "Zoya Kapoor", rowA: { marks: {} }, rowB: { marks: {} },
    cells: { c1: { status: "agreed", value: 4, a: 4, b: 4, confidence: 1 } } }];
  const plan = planFill({ pairs, components: COMPONENTS, gridLabels: GRID, readerStatus: { a: "ok", b: "ok" }, rowStatus });
  assert.equal(plan.writes.length, 1);
  assert.equal(plan.writes[0].admNo, "77");
  assert.equal(plan.checks.length, 0);
});

test("the roster's own order changes nothing about who is matched", () => {
  const roster = [{ admissionNo: "1", rollNo: "1", name: "Asha Rao" },
                  { admissionNo: "2", rollNo: "2", name: "Bela Nair" },
                  { admissionNo: "3", rollNo: "3", name: "Chitra Sen" }];
  const shuffled = [roster[2], roster[0], roster[1]];
  const sheetRows = [{ index: 0, admNo: "2", name: "Bela Nair" },
                     { index: 1, admNo: "", name: "Asha Rao" },
                     { index: 2, admNo: "3", name: "Chitra Sen" }];
  const a = reconcile(sheetRows, roster).decisions.map((d) => [d.sheetRow.name, d.status]);
  const b = reconcile(sheetRows, shuffled).decisions.map((d) => [d.sheetRow.name, d.status]);
  assert.deepEqual(a, b);
  assert.deepEqual(reconcile(sheetRows, shuffled).decisions.map((d) => shuffled[d.rosterIndex].name),
    ["Bela Nair", "Asha Rao", "Chitra Sen"]);
});

test("a row at the bottom of the paper still finds its place in the middle of the roster", () => {
  const roster = [{ admissionNo: "1", rollNo: "1", name: "Asha Rao" },
                  { admissionNo: "2", rollNo: "2", name: "Bela Nair" },
                  { admissionNo: "9", rollNo: "3", name: "Late Admission" }];
  const sheetRows = [{ index: 0, admNo: "9", name: "Late Admission" }];
  const d = reconcile(sheetRows, roster).decisions[0];
  assert.equal(d.status, "matched");
  assert.equal(roster[d.rosterIndex].name, "Late Admission");
});

test("a name written surname first still matches the roster's first-name-first entry", () => {
  const roster = [{ admissionNo: "1", rollNo: "1", name: "Asha Rao" }];
  const sheetRows = [{ index: 0, admNo: "", name: "Rao Asha" }];
  const d = reconcile(sheetRows, roster).decisions[0];
  assert.equal(d.status, "matched");
});

test("two readers that return their rows in different orders are paired by admission number", () => {
  const row = (adm, name) => ({ adm_no: { value: adm }, student_name: { value: name },
    marks: { c1: { value: 4, confidence: 1 } } });
  const A = { rows: [row("1", "Asha Rao"), row("2", "Bela Nair")] };
  const B = { rows: [row("2", "Bela Nair"), row("1", "Asha Rao")] };
  const pairs = compareSheets(A, B);
  assert.equal(pairs.length, 2);
  assert.deepEqual(pairs.map((p) => p.admNo), ["1", "2"]);
  assert.ok(pairs.every((p) => p.cells.c1.status === "agreed"));
});

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
