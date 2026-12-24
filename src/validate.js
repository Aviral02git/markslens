// The sheet can be wrong too: arithmetic, range and plausibility, and what the
// ERP already holds. None of this corrects the sheet; it flags it.

export const TOLERANCE = 0;

export function checkArithmetic(row, components, tolerance = TOLERANCE) {
  const printed = row.printedTotals || {};
  const values = components.map((c) => row.marks[c.key]).filter((v) => typeof v === "number");
  const sum = values.reduce((a, v) => a + v, 0);
  const flags = [];

  if (typeof printed.totalFA === "number" && Math.abs(sum - printed.totalFA) > tolerance) {
    flags.push({
      kind: "arithmetic_mismatch",
      field: "total_fa",
      componentsSum: sum,
      printed: printed.totalFA,
      difference: printed.totalFA - sum
    });
  }
  if (typeof printed.writtenTest === "number" && row.writtenTestMax &&
      (printed.writtenTest < 0 || printed.writtenTest > row.writtenTestMax)) {
    flags.push({ kind: "range_fail", field: "written_test", value: printed.writtenTest, max: row.writtenTestMax });
  }
  if (typeof printed.total === "number" && typeof printed.totalFA === "number" &&
      typeof printed.writtenTest === "number" &&
      Math.abs(printed.total - (printed.totalFA + printed.writtenTest)) > tolerance) {
    flags.push({
      kind: "arithmetic_mismatch",
      field: "total",
      printed: printed.total,
      expected: printed.totalFA + printed.writtenTest
    });
  }
  return flags;
}

export function checkRanges(row, components) {
  const flags = [];
  for (const c of components) {
    const v = row.marks[c.key];
    if (v === null || v === undefined) {
      if ((row.absent || []).includes(c.key)) continue;
      continue;
    }
    if (typeof v !== "number" || Number.isNaN(v)) {
      flags.push({ kind: "range_fail", component: c.key, value: v, max: c.max, reason: "not a number" });
    } else if (v < 0) {
      flags.push({ kind: "range_fail", component: c.key, value: v, max: c.max, reason: "negative" });
    } else if (v > c.max) {
      flags.push({ kind: "range_fail", component: c.key, value: v, max: c.max, reason: "above max" });
    }
    if ((row.absent || []).includes(c.key) && typeof v === "number") {
      flags.push({ kind: "contradiction", component: c.key, reason: "absent with a mark" });
    }
  }
  return flags;
}

// A whole column repeating one value across every row is a copy error until a
// human says otherwise. Small classes are exempt: a genuine tie is normal there.
export function checkCopyError(rows, componentKey, options = {}) {
  const minRows = options.minRows || 6;
  const values = rows.map((r) => r.marks[componentKey]).filter((v) => typeof v === "number");
  if (values.length < minRows) return null;
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  const [value, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const share = count / values.length;
  if (share >= 0.95) {
    return { kind: "copy_error", component: componentKey, value, rows: count, of: values.length };
  }
  return null;
}

export function compareWithExisting(currentValue, newValue) {
  const cur = currentValue === null || currentValue === undefined || currentValue === "" ? null : Number(currentValue);
  const next = newValue === null || newValue === undefined ? null : Number(newValue);
  if (cur === null) return { status: "empty" };
  if (next === null) return { status: "keep", reason: "nothing to write" };
  if (cur === next) return { status: "same" };
  return { status: "already_filled", current: cur, next };
}
