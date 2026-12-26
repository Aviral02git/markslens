// Grid discovery and safe cell writing, framework free.
//
// Nothing here assumes a product, a column index or a page path: the grid is
// found by scoring header text against a synonym vocabulary, and a cell is only
// written when its column was identified as a marks column.

(function () {
  const SYNONYMS = {
    admission: ["admission no", "adm no", "admn no", "adm. no", "admission number", "admno"],
    roll: ["roll no", "roll number", "roll", "r.no", "rno"],
    name: ["name of students", "name of student", "student name", "name", "pupil name"],
    absent: ["is absent", "absent", "ab"],
    leave: ["leave type", "leave", "lv"],
    total_fa: ["total fa", "fa total", "total formative"],
    written_test: ["written test", "wt", "written"],
    total: ["total", "grand total"],
    grade: ["grade", "gr"],
    gp: ["gp", "grade point", "grade points"],
    marks: ["marks", "mark", "score", "obtained marks"]
  };

  const FIELD_ORDER = ["admission", "roll", "name", "absent", "leave", "marks",
    "total_fa", "written_test", "total", "grade", "gp"];

  function norm(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9. ]/g, " ").replace(/\s+/g, " ").trim();
  }

  function wordPattern(syn) {
    const escaped = syn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    return new RegExp("(^|[^a-z0-9])" + escaped + "([^a-z0-9]|$)", "i");
  }

  const PATTERNS = Object.fromEntries(Object.entries(SYNONYMS).map(([field, list]) =>
    [field, list.map((syn) => ({ syn, re: wordPattern(syn) }))]));

  function classify(text) {
    const t = norm(text);
    if (!t) return null;
    for (const field of FIELD_ORDER) {
      for (const { syn } of PATTERNS[field]) {
        if (t === syn) return field;
      }
    }
    // whole-word matching only: "Procedural Ability" must not read as "ab",
    // and "Problem Solving" must not read as "lv"
    for (const field of FIELD_ORDER) {
      for (const { re } of PATTERNS[field]) {
        if (re.test(t)) return field;
      }
    }
    return "component";
  }

  function headerRows(table) {
    const rows = [...table.rows].slice(0, 3);
    return rows.filter((r) => r.querySelectorAll("th").length > 1 ||
      [...r.cells].some((c) => c.tagName === "TH"));
  }

  function analyse(table) {
    const rows = headerRows(table);
    if (!rows.length) return null;
    // the field header row is the last of the candidate header rows
    const headRow = rows[rows.length - 1];
    const cells = [...headRow.cells];
    const map = {};
    const components = [];
    cells.forEach((cell, index) => {
      const field = classify(cell.textContent);
      if (!field) return;
      if (field === "component") {
        components.push({ label: String(cell.textContent).trim(), index });
      } else if (map[field] === undefined) {
        map[field] = index;
      }
    });
    const identity = map.admission !== undefined || map.roll !== undefined || map.name !== undefined;
    const marksish = components.length > 0 || map.marks !== undefined;
    if (!identity || !marksish) return null;
    const score = Object.keys(map).length + components.length * 1.5;
    const signature = cells.map((c) => norm(c.textContent)).join("|") + "#" + cells.length;
    return { headRow, map, components, score, signature, columnCount: cells.length };
  }

  function findGrid(doc) {
    const tables = [...doc.querySelectorAll("table")];
    const analysed = tables.map((t) => ({ table: t, info: analyse(t) }))
      .filter((x) => x.info)
      .sort((a, b) => b.info.score - a.info.score);
    if (!analysed.length) return null;
    const best = analysed[0];
    const second = analysed[1];
    return {
      table: best.table,
      ...best.info,
      runnerUpScore: second ? second.info.score : 0,
      ambiguous: Boolean(second && best.info.score - second.info.score < 1),
      candidates: analysed.map((x) => ({ score: x.info.score, signature: x.info.signature }))
    };
  }

  // ---- one-time column mapping for an ERP whose headers we do not recognise ----

  // The header labels of the most grid-like table, whether or not anything was
  // recognised. Used to build the mapping screen.
  function rawGrid(doc) {
    const scored = [...doc.querySelectorAll("table")].map((table) => {
      const rows = headerRows(table);
      if (!rows.length) return null;
      const headRow = rows[rows.length - 1];
      const cells = [...headRow.cells];
      const labels = cells.map((c) => String(c.textContent).replace(/\s+/g, " ").trim());
      const known = labels.filter((l) => { const f = classify(l); return f && f !== "component"; }).length;
      return { table, headRow, cells, labels, score: known * 2 + labels.length * 0.1 };
    }).filter(Boolean).sort((a, b) => b.score - a.score);
    if (!scored.length) return null;
    const best = scored[0];
    return { ...best, signature: best.labels.map(norm).join("|") + "#" + best.labels.length };
  }

  // A guess for the mapping screen: sample the column values rather than trust
  // the header, so an unfamiliar label still lands on a sensible role.
  function suggestMapping(raw) {
    const rows = [...raw.table.rows];
    const start = rows.indexOf(raw.headRow) + 1;
    const body = rows.slice(start, start + 12).filter((r) => r.cells.length);
    const out = {};
    raw.labels.forEach((label, index) => {
      const field = classify(label);
      if (field && field !== "component") { out[index] = field; return; }
      // a short header that looks like a component code (FA-I, Unit 3, Task-2)
      // is a marks column even though the vocabulary does not know it
      if (/^(fa|formative|unit|test|task|activity|project|skill|app|prac|quiz)[- .]?[ivxlc0-9]+$/i.test(label.replace(/\s+/g, " ").trim())) {
        out[index] = "component";
        return;
      }
      const values = body.map((r) => cellText(r, index)).filter(Boolean);
      if (!values.length) return;
      const numeric = values.filter((v) => /^\d+(\.\d+)?$/.test(v));
      const unique = new Set(values).size === values.length;
      const maxLen = Math.max(...numeric.map((v) => v.length), 0);
      if (numeric.length === values.length) {
        if (unique && maxLen >= 3) out[index] = "admission";
        else if (unique && maxLen <= 2) out[index] = "roll";
        else out[index] = "component";
      } else if (values.every((v) => /^[A-Za-z][A-Za-z .'-]+$/.test(v)) && unique) {
        out[index] = "name";
      }
    });
    return out;
  }

  // mapping: {columnIndex: field} where field is one of FIELDS or "component"
  function applyMapping(raw, mapping, labels) {
    const map = {};
    const components = [];
    raw.labels.forEach((label, index) => {
      const field = mapping[index];
      if (!field) return;
      if (field === "component") {
        components.push({ label: (labels && labels[index]) || label, index });
      } else if (map[field] === undefined) {
        map[field] = index;
      }
    });
    const identity = map.admission !== undefined || map.roll !== undefined || map.name !== undefined;
    const marksish = components.length > 0 || map.marks !== undefined;
    if (!identity || !marksish) return null;
    return {
      table: raw.table, headRow: raw.headRow, map, components,
      score: Object.keys(map).length + components.length * 1.5,
      signature: raw.signature, columnCount: raw.labels.length, mapped: true
    };
  }

  function cellText(row, index) {
    const cell = row.cells[index];
    return cell ? String(cell.textContent || "").trim() : "";
  }

  function readRoster(grid) {
    const out = [];
    const rows = [...grid.table.rows];
    const start = rows.indexOf(grid.headRow) + 1;
    for (let i = start; i < rows.length; i += 1) {
      const row = rows[i];
      if (!row.cells.length) continue;
      const admissionNo = grid.map.admission !== undefined ? cellText(row, grid.map.admission) : "";
      const rollNo = grid.map.roll !== undefined ? cellText(row, grid.map.roll) : "";
      const name = grid.map.name !== undefined ? cellText(row, grid.map.name) : "";
      if (!admissionNo && !name) continue;
      const marksInput = grid.components.length
        ? row.cells[grid.components[0].index].querySelector("input")
        : null;
      out.push({
        rowIndex: i,
        admissionNo,
        rollNo,
        name,
        hasMark: Boolean(marksInput && marksInput.value !== "")
      });
    }
    return out;
  }

  function inputFor(grid, rowIndex, columnIndex) {
    const row = grid.table.rows[rowIndex];
    if (!row) return null;
    const cell = row.cells[columnIndex];
    if (!cell) return null;
    return cell.querySelector("input, textarea") || null;
  }

  function setCellValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(el, String(value));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function componentColumn(grid, label) {
    const want = norm(label);
    return grid.components.find((c) => norm(c.label) === want) || null;
  }

  // decisions: [{admNo, componentLabel, value}]
  function writeMarks(grid, decisions) {
    const writes = [];
    const skipped = [];
    const roster = readRoster(grid);
    const byAdm = new Map(roster.map((r) => [String(r.admissionNo).trim(), r]));
    for (const d of decisions) {
      const row = byAdm.get(String(d.admNo).trim());
      if (!row) { skipped.push({ ...d, reason: "no roster row" }); continue; }
      const col = componentColumn(grid, d.componentLabel);
      if (!col) { skipped.push({ ...d, reason: "no component column" }); continue; }
      const input = inputFor(grid, row.rowIndex, col.index);
      if (!input) { skipped.push({ ...d, reason: "no input in cell" }); continue; }
      const before = input.value;
      setCellValue(input, d.value);
      writes.push({
        admNo: d.admNo, componentLabel: col.label, rowIndex: row.rowIndex,
        columnIndex: col.index, element: input, before, after: String(d.value)
      });
    }
    return { writes, skipped };
  }

  function verify(writes) {
    return writes.map((w) => ({ ...w, readBack: w.element.value, ok: w.element.value === w.after }));
  }

  function highlight(writes) {
    for (const w of writes) {
      w.element.classList.add("written");
      w.element.dataset.written = "1";
    }
  }

  // A cell the teacher should look at after the fill, with the reason kept on
  // the element so a hover or a tap can show it.
  function markCheck(cells) {
    for (const c of cells) {
      if (!c || !c.element) continue;
      c.element.classList.add("needs-check");
      c.element.dataset.check = c.reason || "check this cell";
      c.element.title = c.reason || "check this cell";
    }
  }

  function clearChecks(doc) {
    for (const el of doc.querySelectorAll(".needs-check")) {
      el.classList.remove("needs-check");
      delete el.dataset.check;
      el.removeAttribute("title");
    }
  }

  function cellFor(grid, admNo, componentLabel) {
    const roster = readRoster(grid);
    const row = roster.find((r) => String(r.admissionNo).trim() === String(admNo).trim());
    if (!row) return null;
    const col = componentColumn(grid, componentLabel);
    if (!col) return null;
    return inputFor(grid, row.rowIndex, col.index);
  }

  function revert(writes) {
    for (const w of writes) {
      setCellValue(w.element, w.before);
      w.element.classList.remove("written");
      delete w.element.dataset.written;
    }
  }

  function installSaveGuard(doc, onSave) {
    const handler = (event) => {
      const el = event.target && event.target.closest ? event.target.closest("button, input[type=submit], a") : null;
      if (!el) return;
      const label = norm(el.textContent || el.value || "");
      if (/^(save|submit|update|finish|confirm)$/.test(label)) {
        if (typeof onSave === "function") onSave({ label, element: el, at: new Date().toISOString() });
      }
    };
    doc.addEventListener("click", handler, true);
    return () => doc.removeEventListener("click", handler, true);
  }

  const api = {
    SYNONYMS, norm, classify, findGrid, rawGrid, suggestMapping, applyMapping,
    readRoster, writeMarks, verify,
    highlight, markCheck, clearChecks, cellFor, revert, installSaveGuard, setCellValue, componentColumn, inputFor
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.MarkslensGrid = api;
})();
