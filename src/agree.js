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
    if (a < 0 || a > max) return { status: "range_fail", value: a, a, b, confidence: Math.min(ca, cb) };
    // Two independent readers landing on the same number is the signal. The
    // confidence a model states about its own reading of a photograph is mostly
    // noise: measured on four real register pages, it put every single agreement
    // below the old 0.92 floor while the values matched. The floor stays in the
    // record, it no longer sends an agreement to the teacher.
    const low = Math.min(ca, cb) < MIN_CONFIDENCE;
    return { status: "agreed", value: a, a, b, confidence: Math.min(ca, cb), low_confidence: low };
  }
  if (a === null && b === null) return { status: "illegible", value: null, a, b, confidence: Math.min(ca, cb) };
  return { status: "disagree", value: null, a, b, confidence: Math.min(ca, cb) };
}

// A real register has rows with no admission number written in at all, and the
// readers return null for those. Keying every row by admission number alone put
// all of them under one key, so all but one student's marks disappeared from the
// comparison. A row is matched by admission number first, then by name, and any
// row left over is still shown with every cell a disagreement, so nothing is
// dropped without a person seeing it.
function nameKey(row) {
  const name = row && row.student_name && row.student_name.value;
  if (!name) return null;
  const flat = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "");
  return flat ? "name:" + flat : null;
}

function admKey(row) {
  const adm = row && row.adm_no && row.adm_no.value;
  if (adm === null || adm === undefined) return null;
  const flat = String(adm).trim();
  return flat ? "adm:" + flat : null;
}

export function compareSheets(readerA, readerB) {
  const rowsA = (readerA && readerA.rows) || [];
  const rowsB = (readerB && readerB.rows) || [];
  const pairs = [];
  const openA = new Set(rowsA.map((_, i) => i));
  const openB = new Set(rowsB.map((_, i) => i));

  for (const keyOf of [admKey, nameKey]) {
    const indexB = new Map();
    for (const j of openB) {
      const k = keyOf(rowsB[j]);
      if (k && !indexB.has(k)) indexB.set(k, j);
    }
    for (const i of [...openA]) {
      const k = keyOf(rowsA[i]);
      if (!k) continue;
      const j = indexB.get(k);
      if (j === undefined || !openB.has(j)) continue;
      pairs.push({ rowA: rowsA[i], rowB: rowsB[j] });
      openA.delete(i);
      openB.delete(j);
    }
  }
  for (const i of openA) pairs.push({ rowA: rowsA[i], rowB: null });
  for (const j of openB) pairs.push({ rowA: null, rowB: rowsB[j] });

  const results = [];
  for (const pair of pairs) {
    const admNo = String((pair.rowA && pair.rowA.adm_no && pair.rowA.adm_no.value)
      || (pair.rowB && pair.rowB.adm_no && pair.rowB.adm_no.value) || "");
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
    results.push({
      admNo,
      nameA: pair.rowA && pair.rowA.student_name && pair.rowA.student_name.value,
      nameB: pair.rowB && pair.rowB.student_name && pair.rowB.student_name.value,
      rowA: pair.rowA, rowB: pair.rowB, cells
    });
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
