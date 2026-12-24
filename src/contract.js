// The extraction contract: what a reader must return, and what we refuse.

export const REQUIRED_ROW_FIELDS = ["adm_no", "student_name", "marks"];

export function validateResponse(json, expectedComponents) {
  const errors = [];
  const warn = [];
  if (!json || typeof json !== "object") return { ok: false, errors: ["not an object"], warnings: [] };

  const header = json.header || {};
  for (const f of ["session", "subject", "section"]) {
    if (!header[f] || String(header[f]).trim() === "") errors.push("header." + f + " missing");
  }

  const comps = Array.isArray(json.components) ? json.components : [];
  if (!comps.length) errors.push("components missing");
  const keys = comps.map((c) => c && c.key).filter(Boolean);
  if (keys.length !== comps.length) errors.push("component without a key");
  if (new Set(keys).size !== keys.length) errors.push("duplicate component key");

  if (expectedComponents && expectedComponents.length) {
    const missing = expectedComponents.filter((k) => !keys.includes(k));
    const extra = keys.filter((k) => !expectedComponents.includes(k));
    if (missing.length) errors.push("components missing from response: " + missing.join(", "));
    if (extra.length) warn.push("components not on the sheet: " + extra.join(", "));
  }

  const rows = Array.isArray(json.rows) ? json.rows : [];
  if (!rows.length) errors.push("rows missing");
  rows.forEach((row, i) => {
    if (!row || typeof row !== "object") { errors.push("row " + i + " is not an object"); return; }
    if (!row.adm_no || String(row.adm_no.value || "").trim() === "") {
      if (!row.student_name || String(row.student_name.value || "").trim() === "") {
        errors.push("row " + i + " has neither admission number nor name");
      }
    }
    const marks = row.marks || {};
    for (const k of keys) {
      const cell = marks[k];
      if (!cell) { errors.push("row " + i + " missing component " + k); continue; }
      if (cell.value !== null && cell.value !== undefined) {
        if (typeof cell.value !== "number" || Number.isNaN(cell.value)) {
          errors.push("row " + i + " " + k + " value is not a number");
        }
      }
      if (typeof cell.confidence !== "number" || cell.confidence < 0 || cell.confidence > 1) {
        warn.push("row " + i + " " + k + " confidence out of range");
      }
    }
  });

  return { ok: errors.length === 0, errors, warnings: warn };
}

export function componentMax(json, key, fallback = 5) {
  const c = (json.components || []).find((x) => x && x.key === key);
  return c && typeof c.max_marks === "number" ? c.max_marks : fallback;
}
