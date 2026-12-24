// Stub readers: they stand in for the two vision models until keys exist, so the
// agreement, reconciliation and validation paths can be exercised end to end.
// They read the generated truth and inject seeded errors. They are NOT models,
// and every number produced with them is labelled that way.

const CONFUSIONS = [[1, 7], [7, 1], [4, 9], [9, 4], [5, 6], [6, 5], [3, 8], [8, 3]];

export function hash01(str) {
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

export function readerFromTruth(sheet, { seed, errorRate = 0.05, nameNoise = 0.05, sharedBias = 0.02 }) {
  const r = rng(seed);
  const components = sheet.components.map((c) => ({ key: c.key, header_text: c.label, max_marks: c.max }));
  const rows = sheet.rows.map((row) => {
    const marks = {};
    for (const c of sheet.components) {
      const truth = row.marks[c.key];
      let value = truth;
      let biased = false;
      if (typeof truth === "number" && r() < errorRate) {
        const pair = CONFUSIONS[Math.floor(r() * CONFUSIONS.length)];
        if (truth === pair[0]) value = pair[1];
      }
      if (typeof truth === "number" && r() < errorRate * 0.3) {
        const old = (row.crossedOut || {})[c.key];
        if (typeof old === "number") value = old;
      }
      if (typeof truth === "number" && sharedBias > 0 && hash01(String(row.admNo) + "|" + c.key) < sharedBias) {
        value = Math.max(0, truth - 1);
        biased = true;
      }
      marks[c.key] = {
        value: typeof value === "number" ? value : null,
        confidence: value === truth || biased ? 0.97 : 0.62,
        raw: String(value ?? ""),
        dash: (row.absent || []).includes(c.key),
        blank: (row.blank || []).includes(c.key),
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
      illegible: false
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
    warnings: [],
    _stub: true
  };
}

export function rosterFromTruth(sheet, extra = []) {
  const roster = sheet.rows
    .filter((r) => !String(r.admNo).startsWith("99"))
    .map((r, i) => ({ admissionNo: String(r.admNo), rollNo: String(i + 1), name: r.name }));
  return roster.concat(extra);
}
