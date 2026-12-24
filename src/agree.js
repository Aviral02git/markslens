// Two readers, one rule: agree and pass sanity, or a human decides. Never
// "the more confident model wins": that shortcut turns this into ordinary OCR.

export const MIN_CONFIDENCE = 0.92;

export function normaliseMark(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function compareCell(cellA, cellB, max) {
  const a = normaliseMark(cellA && cellA.value);
  const b = normaliseMark(cellB && cellB.value);
  const ca = (cellA && cellA.confidence) || 0;
  const cb = (cellB && cellB.confidence) || 0;
  const dashA = !!(cellA && cellA.dash);
  const dashB = !!(cellB && cellB.dash);
  const blankA = !!(cellA && cellA.blank);
  const blankB = !!(cellB && cellB.blank);

  if (dashA && dashB) return { status: "absent", value: null, a, b, confidence: Math.min(ca, cb) };
  if (blankA && blankB) return { status: "blank", value: null, a, b, confidence: Math.min(ca, cb) };
  if (a !== null && b !== null && a === b) {
    if (Math.min(ca, cb) < MIN_CONFIDENCE) {
      return { status: "low_confidence", value: a, a, b, confidence: Math.min(ca, cb) };
    }
    if (a < 0 || a > max) return { status: "range_fail", value: a, a, b, confidence: Math.min(ca, cb) };
    return { status: "agreed", value: a, a, b, confidence: Math.min(ca, cb) };
  }
  if (a === null && b === null) return { status: "illegible", value: null, a, b, confidence: Math.min(ca, cb) };
  return { status: "disagree", value: null, a, b, confidence: Math.min(ca, cb) };
}

export function compareSheets(readerA, readerB) {
  const byAdm = new Map();
  for (const row of readerA.rows || []) {
    const key = String((row.adm_no && row.adm_no.value) || row.rowKey || "");
    byAdm.set(key, { rowA: row, rowB: null });
  }
  for (const row of readerB.rows || []) {
    const key = String((row.adm_no && row.adm_no.value) || row.rowKey || "");
    if (byAdm.has(key)) byAdm.get(key).rowB = row;
    else byAdm.set(key, { rowA: null, rowB: row });
  }
  const results = [];
  for (const [admNo, pair] of byAdm) {
    const comps = new Set([
      ...Object.keys((pair.rowA && pair.rowA.marks) || {}),
      ...Object.keys((pair.rowB && pair.rowB.marks) || {})
    ]);
    const cells = {};
    for (const comp of comps) {
      const max = maxFor(pair, comp);
      cells[comp] = compareCell(
        pair.rowA && pair.rowA.marks && pair.rowA.marks[comp],
        pair.rowB && pair.rowB.marks && pair.rowB.marks[comp],
        max
      );
    }
    results.push({ admNo, nameA: pair.rowA && pair.rowA.student_name && pair.rowA.student_name.value,
      nameB: pair.rowB && pair.rowB.student_name && pair.rowB.student_name.value,
      rowA: pair.rowA, rowB: pair.rowB, cells });
  }
  return results;
}

function maxFor(pair, comp) {
  for (const row of [pair.rowA, pair.rowB]) {
    const c = row && row._max && row._max[comp];
    if (typeof c === "number") return c;
  }
  return 5;
}

export function summarise(pairs) {
  let cells = 0, agreed = 0, disagree = 0, absent = 0, blank = 0, low = 0, rangeFail = 0;
  for (const p of pairs) {
    for (const cell of Object.values(p.cells)) {
      cells += 1;
      if (cell.status === "agreed") agreed += 1;
      else if (cell.status === "disagree") disagree += 1;
      else if (cell.status === "absent") absent += 1;
      else if (cell.status === "blank") blank += 1;
      else if (cell.status === "low_confidence") low += 1;
      else if (cell.status === "range_fail") rangeFail += 1;
    }
  }
  return { cells, agreed, disagree, absent, blank, low_confidence: low, range_fail: rangeFail };
}
