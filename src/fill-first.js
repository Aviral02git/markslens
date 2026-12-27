// Fill first, verify after.
//
// The strict gate asks the teacher before anything is written. This module is
// the other order, which is the default now: every number the readers produced
// goes into the grid, and every cell a person should look at is marked where it
// sits, with the reason next to it. Nothing is dropped and nothing is invented.
//
// What is never written: a crossed-out entry (the teacher cancelled it), a cell
// where both readers saw nothing, and a row with no admission number (there is
// no row to write it to). Those still appear in the check list.

export const CHECK_KIND = {
  DISAGREE: "disagree",
  ONE_READER: "one_reader",
  LOW_CONFIDENCE: "low_confidence",
  CROSSED_OUT: "crossed_out",
  ILLEGIBLE: "illegible",
  RANGE_FAIL: "range_fail",
  NO_ADM: "no_adm",
  UNMAPPED: "unmapped",
  ROW_ONLY_ONE_READER: "row_only_one_reader"
};

// A disagreement has two numbers and no honest way to prefer one, so the first
// reader's value goes in the cell and the reason carries both. The cell is
// marked, so the number is a starting point for the teacher, not a decision.
export function normLabel(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

// A register header and an ERP column do not always use the same words for the
// same thing: a real sheet says SPATIAL REASONING where the grid says Spatial
// Relationships. Only these listed spellings are treated as the same column, and
// anything not on the list is reported as unmapped rather than guessed.
const ALIASES = [
  ["conceptualunderstanding", "concept", "concepts"],
  ["spatialreasoning", "spatialrelationships", "spatialrelationship", "spatial"],
  ["unitconversion", "units", "unitconversions"],
  ["procedural", "proceduralability", "procedure", "procedures"],
  ["problemsolving", "problemsolvings", "problemsolv"],
  ["mathematicalsensibility", "mathsensibility", "mathematicalsensibilities"],
  ["written", "writtentest", "writtenexam"],
  ["reading", "readingskill", "readingskills"],
  ["writing", "writingskill", "writingskills"],
  ["notebook", "notebooks"],
  ["portfolio", "portfolios"],
  ["labwork", "lab"]
];
const CANON = new Map();
for (const group of ALIASES) for (const name of group) CANON.set(name, group[0]);

export function canonicalLabel(s) {
  // "SPATIAL RELATIONSHIP (5)" and "Spatial Relationships" are the same column:
  // a register prints the maximum in brackets after the column name.
  const flat = normLabel(String(s || "").replace(/\(\s*\d+\s*\)/g, " "));
  return CANON.get(flat) || flat;
}

function pick(cell) {
  if (cell.a === null || cell.a === undefined) return cell.b;
  return cell.a;
}

function crossedIn(pair, comp) {
  const a = pair.rowA && pair.rowA.marks && pair.rowA.marks[comp];
  const b = pair.rowB && pair.rowB.marks && pair.rowB.marks[comp];
  return Boolean((a && a.crossed_out) || (b && b.crossed_out));
}

// pairs: from compareSheets. components: [{key, label}]. gridLabels: the
// component labels the open grid has a column for. readerStatus: {a, b} each
// "ok" or "failed".
export function planFill({ pairs, components, gridLabels, readerStatus, rowStatus }) {
  const writes = [];
  const checks = [];
  const unmapped = new Map();
  const labelOf = new Map((components || []).map((c) => [c.key, c.label || c.header_text || c.key]));
  // The grid's own spelling wins: a sheet header in capitals and a grid column
  // in title case are the same column.
  const gridByNorm = new Map((gridLabels || []).map((l) => [canonicalLabel(l), l]));
  const status = readerStatus || { a: "ok", b: "ok" };
  const bothRan = status.a === "ok" && status.b === "ok";
  const missing = [status.a === "ok" ? null : "A", status.b === "ok" ? null : "B"].filter(Boolean).join(" and ");

  const push = (admNo, name, comp, label, kind, reason, extra) => {
    checks.push({ admNo, name, comp, label, kind, reason, ...(extra || {}) });
  };

  const rowState = rowStatus instanceof Map ? rowStatus : new Map(Object.entries(rowStatus || {}));

  // A column one reader never read at all (it dropped three total columns, for
  // example) is one fact about the page, not nineteen conflicts. Those cells are
  // written from the reader that did read them and covered by a page flag.
  const coverage = new Map();
  for (const pair of pairs || []) {
    for (const [comp, cell] of Object.entries(pair.cells || {})) {
      const c = coverage.get(comp) || { a: 0, b: 0 };
      if (cell && cell.a !== null && cell.a !== undefined) c.a += 1;
      if (cell && cell.b !== null && cell.b !== undefined) c.b += 1;
      coverage.set(comp, c);
    }
  }
  const oneReaderColumn = (comp) => {
    const c = coverage.get(comp);
    return Boolean(c) && ((c.a > 0 && c.b === 0) || (c.b > 0 && c.a === 0));
  };

  for (const pair of pairs || []) {
    const sheetAdm = String(pair.admNo || "").trim();
    const name = pair.nameA || pair.nameB || "";
    const onlyOneRow = !pair.rowA || !pair.rowB;
    const state = rowState.get(sheetAdm || "name:" + normLabel(name)) || null;
    const values = Object.entries(pair.cells || {})
      .map(([comp, cell]) => {
        const v = cell && cell.value !== null && cell.value !== undefined ? cell.value : null;
        return v === null ? null : `${labelOf.get(comp) || comp} ${v}`;
      })
      .filter(Boolean);
    const carried = values.length ? ` (it carried ${values.join(", ")})` : "";

    // A row the roster cannot place is still the teacher's row: it stays in the
    // list with every number it carried, and nothing is written for it.
    if (state && state.kind && state.kind !== "matched") {
      // One card for the row, not one per column: the row is the thing to
      // settle. Its cells still count in the "cells need a check" total.
      const cells = Object.keys(pair.cells || {}).length;
      checks.push({ admNo: sheetAdm, name, comp: null, label: "row", kind: state.kind,
        reason: state.reason + carried, written: false, row: true, weight: cells,
        candidates: state.candidates || [] });
      continue;
    }

    // The admission number to write under is the roster's, which is how a row
    // matched by name (a late admission, no number written in) still lands.
    const admNo = String((state && state.rosterAdm) || sheetAdm).trim();

    if (!admNo) {
      const cells = Object.keys(pair.cells || {}).length;
      checks.push({ admNo: "", name, comp: null, label: "row", kind: CHECK_KIND.NO_ADM,
        reason: "this row has no admission number on the sheet and no roster row to take one from" + carried,
        written: false, row: true, weight: cells });
      continue;
    }

    for (const [comp, cell] of Object.entries(pair.cells || {})) {
      const label = labelOf.get(comp) || comp;
      const gridLabel = gridByNorm.get(canonicalLabel(label)) || null;
      const inGrid = Boolean(gridLabel);
      const crossed = crossedIn(pair, comp);

      if (!inGrid) {
        // One card per column the grid does not have, not one per cell: the
        // column is the decision, and a page with three total columns would
        // otherwise fill the list with fifty-seven identical cards.
        unmapped.set(label, (unmapped.get(label) || 0) + 1);
        continue;
      }
      if (crossed) {
        push(admNo, name, comp, gridLabel, CHECK_KIND.CROSSED_OUT,
          "crossed out on the sheet, so nothing was written", { written: false });
        continue;
      }
      // A row only one reader found is a row-level problem, but only when both
      // readers actually ran: a reader that was down says nothing about the row.
      if (bothRan && onlyOneRow) {
        push(admNo, name, comp, gridLabel, CHECK_KIND.ROW_ONLY_ONE_READER,
          "only one reader found this row, so every cell in it needs a look",
          { written: false });
        continue;
      }

      if (bothRan && oneReaderColumn(comp)) {
        const v = cell.a !== null && cell.a !== undefined ? cell.a : cell.b;
        if (v === null || v === undefined) continue;
        writes.push({ admNo, componentLabel: gridLabel, value: v });
        continue;
      }

      if (!bothRan) {
        const v = cell.a !== null && cell.a !== undefined ? cell.a : cell.b;
        const sawNothing = (cell.dash && cell.a === null && cell.b === null) || (cell.blank && cell.a === null && cell.b === null);
        if (sawNothing) continue;
        if (v === null || v === undefined) {
          push(admNo, name, comp, gridLabel, CHECK_KIND.ILLEGIBLE,
            `only ${missing === "A" ? "B" : "A"} ran and it read nothing here`, { written: false });
          continue;
        }
        writes.push({ admNo, componentLabel: gridLabel, value: v });
        push(admNo, name, comp, gridLabel, CHECK_KIND.ONE_READER,
          `only one reader ran (${missing} was unavailable), it read ${v}`, { written: true, value: v, a: cell.a, b: cell.b });
        continue;
      }

      switch (cell.status) {
        case "agreed":
          writes.push({ admNo, componentLabel: gridLabel, value: cell.value });
          break;
        case "absent":
        case "blank":
          break;
        case "low_confidence":
          writes.push({ admNo, componentLabel: gridLabel, value: cell.value });
          push(admNo, name, comp, gridLabel, CHECK_KIND.LOW_CONFIDENCE,
            `both readers read ${cell.value}, but only at ${Number(cell.confidence || 0).toFixed(2)} confidence`,
            { written: true, value: cell.value, a: cell.a, b: cell.b });
          break;
        case "disagree": {
          const value = pick(cell);
          if (value === null || value === undefined) {
            push(admNo, name, comp, gridLabel, CHECK_KIND.ILLEGIBLE,
              `the readers read different things and neither number is usable`, { written: false, a: cell.a, b: cell.b });
            break;
          }
          writes.push({ admNo, componentLabel: gridLabel, value });
          push(admNo, name, comp, gridLabel, CHECK_KIND.DISAGREE,
            `readers disagree, A read ${cell.a === null ? "nothing" : cell.a} and B read ${cell.b === null ? "nothing" : cell.b}; ${value} was written`,
            { written: true, value, a: cell.a, b: cell.b });
          break;
        }
        case "range_fail":
          writes.push({ admNo, componentLabel: gridLabel, value: cell.value });
          push(admNo, name, comp, gridLabel, CHECK_KIND.RANGE_FAIL,
            `${cell.value} is above this column's maximum`, { written: true, value: cell.value, a: cell.a, b: cell.b });
          break;
        case "illegible":
          push(admNo, name, comp, gridLabel, CHECK_KIND.ILLEGIBLE,
            "nothing readable in this cell, so nothing was written", { written: false, a: cell.a, b: cell.b });
          break;
        default:
          push(admNo, name, comp, label, cell.status,
            `the readers could not settle this cell (${cell.status})`, { written: false, a: cell.a, b: cell.b });
      }
    }
  }
  for (const [label, cells] of unmapped) {
    checks.push({ admNo: "", name: "", comp: null, label, kind: CHECK_KIND.UNMAPPED,
      reason: `"${label}" is not a column in the open grid, so ${cells} cell${cells === 1 ? "" : "s"} were not written`,
      written: false, row: true, weight: cells });
  }

  return { writes, checks };
}

export function summariseFill(plan) {
  const written = plan.writes.length;
  // A row-level card stands for every cell in that row, so the count stays a
  // count of cells while the list stays a list of things to settle.
  const needsCheck = plan.checks.reduce((n, c) => n + (c.weight || 1), 0);
  return {
    written,
    needsCheck,
    writtenAndChecked: plan.checks.filter((c) => c.written).length,
    notWritten: plan.checks.filter((c) => !c.written).reduce((n, c) => n + (c.weight || 1), 0)
  };
}
