// Confirm screen. Two readers read the sheet, then one of two orders:
//
// fill (default): every number the readers produced goes into the grid, and the
// cells worth a second look are marked where they sit with the reason. One line
// above the grid counts them, Save is allowed, and the export carries the list.
//
// strict: nothing is written until every exception has a decision, which is the
// older flow and stays available as the other option.

import { compareSheets } from "../src/agree.js";
import { planFill, summariseFill } from "../src/fill-first.js";
import { reconcile } from "../src/match.js";
import { checkArithmetic, checkRanges } from "../src/validate.js";
import { readerFromTruth, rosterFromTruth } from "../src/stub-readers.js";
import { SUBJECTS } from "../replica/config.js";

const SHEETS = ["sheet-01","sheet-02","sheet-03","sheet-04","sheet-05","sheet-06",
  "sheet-07","sheet-08","sheet-09","sheet-10","sheet-11","sheet-12","sheet-13"];

const el = (id) => document.getElementById(id);
const state = {
  flow: "fill",
  sheet: null,
  pairs: [],
  cards: [],
  resolutions: new Map(),
  writes: [],
  plan: null,
  checks: [],
  marked: [],
  nextAt: 0,
  readerStatus: { a: "ok", b: "ok" },
  readerNames: { a: "stub A", b: "stub B" },
  saved: false,
  autoAccepted: 0,
  rosterExtra: [{ admissionNo: "9001", rollNo: "90", name: "Ira Menon" },
                { admissionNo: "9004", rollNo: "91", name: "Neel Kapoor" }]
};

function fillSheetSelect() {
  const sel = el("sheet");
  for (const id of SHEETS) {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = id;
    sel.append(o);
  }
  sel.value = "sheet-01";
}

function openGrid() {
  const frame = el("frame");
  const G = window.MarkslensGrid;
  const store = window.MarkslensMappingStore;
  const grid = store ? store.gridFor(frame.contentDocument, G) : G.findGrid(frame.contentDocument);
  return { frame, G, grid };
}

function gridLabels() {
  const { grid } = openGrid();
  return grid ? grid.components.map((c) => c.label) : [];
}

// --- loading a sheet -------------------------------------------------------

async function loadStub(id) {
  const sheet = await (await fetch(`../eval/truth/${id}.json`)).json();
  el("sheet-img").src = `../eval/sheets/${id}.png`;
  el("sheet-meta").textContent =
    `${sheet.header.subject} · ${sheet.header.section} · ${sheet.components.length} components · ${sheet.rows.length} rows`;
  state.readerNames = { a: "stub A", b: "stub B" };
  state.readerStatus = { a: "ok", b: "ok" };
  const readerA = readerFromTruth(sheet, { seed: 1000 + sheet.seed });
  const readerB = readerFromTruth(sheet, { seed: 7000 + sheet.seed, errorRate: 0.07 });
  return { sheet, readerA, readerB };
}

// A photo run is the three files eval/read-real.js writes next to the processed
// image: <prefix>-reader-a.json, <prefix>-reader-b.json and <prefix>-read.json.
// The model call happens there, not in this page, so no key ever sits in a page
// and no school sheet is sent from a browser.
async function loadPhoto(prefix) {
  const read = await (await fetch(`${prefix}-read.json`)).json();
  const status = { a: read.readers.a.status, b: read.readers.b.status };
  const ra = status.a === "ok" ? await (await fetch(`${prefix}-reader-a.json`)).json() : null;
  const rb = status.b === "ok" ? await (await fetch(`${prefix}-reader-b.json`)).json() : null;
  const base = ra || rb;
  const components = (base.components || []).map((c, i) => ({
    key: c.key, label: c.header_text || `Column ${i + 1}`, max: c.max_marks || 5
  }));
  const rows = [];
  const seen = new Set();
  for (const r of [...((ra && ra.rows) || []), ...((rb && rb.rows) || [])]) {
    const admNo = (r.adm_no && r.adm_no.value) || "";
    const name = (r.student_name && r.student_name.value) || "";
    const key = admNo || name;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    rows.push({ admNo, name });
  }
  const sheet = {
    header: { subject: (base.header && base.header.subject) || "Mathematics",
      section: (base.header && base.header.section) || "", session: "" },
    components, rows
  };
  el("sheet-img").src = `${prefix}.png`;
  el("sheet-meta").textContent =
    `${read.image} · ${components.length} columns · ${rows.length} rows · ` +
    `reader A ${status.a === "ok" ? "read " + read.readers.a.rows + " rows" : "failed"}, ` +
    `reader B ${status.b === "ok" ? "read " + read.readers.b.rows + " rows" : "failed"}`;
  state.readerNames = {
    a: status.a === "ok" ? read.readers.a.model : "unavailable",
    b: status.b === "ok" ? read.readers.b.model : "unavailable"
  };
  state.readerStatus = status;
  return { sheet, readerA: ra || { rows: [] }, readerB: rb || { rows: [] } };
}

// --- run -------------------------------------------------------------------

async function run() {
  const params = new URLSearchParams(location.search);
  const photo = params.get("photo");
  const loaded = photo ? await loadPhoto(photo) : await loadStub(el("sheet").value);
  state.sheet = loaded.sheet;
  state.pairs = compareSheets(loaded.readerA, loaded.readerB);
  el("reader-a").textContent = state.readerNames.a;
  el("reader-b").textContent = state.readerNames.b;

  const sheetRows = state.sheet.rows.map((r, i) => ({ index: i, admNo: String(r.admNo || ""), name: r.name || "" }));
  const roster = photo
    ? sheetRows.map((r) => ({ admissionNo: r.admNo, rollNo: "", name: r.name }))
    : rosterFromTruth(state.sheet, state.rosterExtra);
  state.rec = reconcile(sheetRows, roster);

  state.resolutions = new Map();
  state.autoAccepted = 0;
  state.saved = false;
  state.cards = buildCards(state.sheet, gridLabels());
  if (state.flow === "fill") fillFirst();
  else renderStrict();
}

// --- fill first ------------------------------------------------------------

function fillFirst() {
  const { frame, G, grid } = openGrid();
  const status = el("fill-status");
  state.checks = [];
  state.marked = [];
  state.nextAt = 0;
  if (!grid) {
    status.textContent = "This grid's columns are not mapped yet. Open map.html, map them once, then come back.";
    return;
  }
  G.clearChecks(frame.contentDocument);
  const labels = grid.components.map((c) => c.label);
  const components = state.sheet.components.map((c) => ({ key: c.key, label: c.label, header_text: c.label }));
  state.plan = planFill({ pairs: state.pairs, components, gridLabels: labels, readerStatus: state.readerStatus });
  const summary = summariseFill(state.plan);

  const { writes, skipped } = G.writeMarks(grid, state.plan.writes);
  const verified = G.verify(writes);
  const ok = verified.filter((w) => w.ok);
  G.highlight(ok);
  state.writes = verified;

  // Mark the cells worth a look where they sit, and keep the element so the
  // check list can jump to it.
  const toMark = [];
  for (const check of state.plan.checks) {
    if (!check.comp) continue;
    const element = G.cellFor(grid, check.admNo, check.label);
    check.element = element || null;
    if (element) toMark.push({ element, reason: check.reason });
  }
  G.markCheck(toMark);
  state.checks = state.plan.checks;
  state.marked = state.checks.filter((c) => c.element).map((c) => c.element);

  const replica = frame.contentWindow && frame.contentWindow.MarkslensReplica;
  if (replica && typeof replica.refreshStatus === "function") replica.refreshStatus();

  el("revert").disabled = false;
  renderChecks();
  const notWritten = summary.notWritten;
  status.textContent =
    `${ok.length} cells filled from the readers` +
    (skipped.length ? `, ${skipped.length} could not be placed` : "") +
    (notWritten ? `, ${notWritten} left blank` : "") +
    `. Not saved: the teacher presses Save.`;
}

function renderChecks() {
  const list = el("review");
  list.replaceChildren();
  list.className = "review check-list";
  el("review-title").textContent = "Checks";
  const total = state.checks.length;
  const written = state.checks.filter((c) => c.written).length;
  const counter = el("counter");
  counter.textContent = total
    ? `${total} cells need a check · ${state.writes.filter((w) => w.ok).length} filled`
    : `${state.writes.filter((w) => w.ok).length} cells filled, nothing needs a check`;
  counter.className = "counter " + (total ? "locked" : "done");

  const bar = el("check-bar");
  bar.hidden = false;
  el("check-count").textContent = total ? `${total} cells need a check` : "nothing needs a check";
  el("check-now").textContent = total
    ? `${written} of them already hold a number, ${total - written} are blank on purpose.`
    : "";
  el("next-check").disabled = !total;

  el("accept-agreed").hidden = true;
  el("fill-agreed").hidden = true;
  el("fill").hidden = true;
  el("export").hidden = false;
  el("export-checks").hidden = false;

  for (const check of state.checks) {
    const div = document.createElement("div");
    div.className = "card";
    const who = document.createElement("div");
    who.className = "who";
    const left = document.createElement("span");
    left.textContent = check.name || check.label;
    const right = document.createElement("span");
    right.textContent = `${check.admNo || "no adm no"} · ${check.label}`;
    who.append(left, right);
    div.append(who);
    const d = document.createElement("div");
    d.className = "detail";
    d.textContent = check.reason;
    div.append(d);
    if (check.element) {
      const jump = document.createElement("button");
      jump.type = "button";
      jump.className = "jump";
      jump.textContent = "Show me";
      jump.addEventListener("click", () => jumpTo(check.element, check.reason));
      div.append(jump);
    }
    list.append(div);
  }
}

function jumpTo(element, reason) {
  if (!element) return;
  element.scrollIntoView({ block: "center" });
  element.focus({ preventScroll: true });
  el("check-now").textContent = reason || "";
}

el("next-check").addEventListener("click", () => {
  if (!state.marked.length) return;
  const element = state.marked[state.nextAt % state.marked.length];
  const check = state.checks.find((c) => c.element === element);
  state.nextAt += 1;
  jumpTo(element, check ? check.reason : "");
});

// A tap on a marked cell says why it is marked.
el("frame").addEventListener("load", () => {
  const doc = el("frame").contentDocument;
  if (!doc) return;
  doc.addEventListener("click", (event) => {
    const cell = event.target && event.target.closest ? event.target.closest("[data-check]") : null;
    if (cell) el("check-now").textContent = cell.dataset.check;
  }, true);
});

// --- strict gate -----------------------------------------------------------

const AUTO_STATUS = new Set(["agreed", "absent", "blank"]);
const BULK_KINDS = new Set(["low_confidence", "absent", "blank", "no_mark"]);

function bulkResolution(card) {
  switch (card.kind) {
    case "low_confidence": return { action: "accept", value: card.value, actor: "bulk" };
    case "absent": return { action: "absent", actor: "bulk" };
    case "blank":
    case "no_mark": return { action: "blank", actor: "bulk" };
    default: return null;
  }
}

function acceptAllAgreed() {
  let resolved = 0;
  for (const card of state.cards) {
    if (state.resolutions.has(card.id)) continue;
    const resolution = bulkResolution(card);
    if (!resolution) continue;
    state.resolutions.set(card.id, resolution);
    resolved += 1;
  }
  renderStrict();
  return resolved;
}

function buildCards(sheet, labels) {
  const cards = [];
  const byAdm = new Map(state.rec.decisions.map((d) => [String(d.sheetRow.admNo), d]));

  for (const pair of state.pairs) {
    const sheetRow = sheet.rows.find((r) => String(r.admNo) === String(pair.admNo));
    const match = byAdm.get(String(pair.admNo));
    const displayName = sheetRow ? sheetRow.name : pair.nameA;

    if (match && match.status !== "matched") {
      cards.push({
        id: "row|" + pair.admNo,
        kind: match.exception || "row",
        admNo: pair.admNo,
        name: displayName,
        detail: match.exception === "ambiguous_name"
          ? "Two or more students could be this row. Pick one."
          : match.exception === "duplicate"
            ? "This student already appeared once on the sheet."
            : "This row is not in the roster.",
        candidates: match.candidates || []
      });
    }

    // A photographed sheet has no printed totals to check against, so the
    // arithmetic and range flags only run when the sheet carries its own marks.
    const flags = sheetRow && sheetRow.marks
      ? [...checkArithmetic(sheetRow, sheet.components), ...checkRanges(sheetRow, sheet.components)]
      : [];
    const arithmetic = flags.find((f) => f.kind === "arithmetic_mismatch");
    if (arithmetic) {
      cards.push({
        id: "arith|" + pair.admNo,
        kind: "arithmetic_mismatch",
        admNo: pair.admNo,
        name: displayName,
        detail: `Components add to ${arithmetic.componentsSum}, the sheet prints ${arithmetic.printed}. Neither number is corrected by the tool.`
      });
    }

    for (const [comp, cell] of Object.entries(pair.cells)) {
      const label = (sheet.components.find((c) => c.key === comp) || {}).label || comp;
      if (!labels.includes(label)) {
        cards.push({ id: "unmapped|" + pair.admNo + "|" + comp, kind: "unmapped_column",
          admNo: pair.admNo, comp, label, name: displayName,
          detail: "This column is not in the open grid, so nothing is written for it." });
        continue;
      }
      const crossed = pair.rowA && pair.rowA.marks[comp] && pair.rowA.marks[comp].crossed_out;
      if (AUTO_STATUS.has(cell.status) && !crossed) { state.autoAccepted += 1; continue; }
      cards.push({
        id: "cell|" + pair.admNo + "|" + comp,
        kind: cell.status === "agreed" ? "crossed_out" : cell.status,
        admNo: pair.admNo, comp, label, name: displayName,
        a: cell.a, b: cell.b, value: cell.value
      });
    }
  }

  for (const u of state.rec.unmatchedRoster) {
    cards.push({ id: "nomark|" + u.roster.admissionNo, kind: "no_mark",
      admNo: u.roster.admissionNo, name: u.roster.name,
      detail: "In the roster, no mark on the sheet." });
  }
  return cards;
}

function resolve(id, resolution) {
  state.resolutions.set(id, resolution);
  renderStrict();
}

function renderStrict() {
  el("review").className = "review";
  el("review-title").textContent = "Decisions";
  el("check-bar").hidden = true;
  el("accept-agreed").hidden = false;
  el("fill-agreed").hidden = false;
  el("fill").hidden = false;
  el("export").hidden = false;
  el("export-checks").hidden = true;

  const review = el("review");
  review.replaceChildren();
  const open = state.cards.filter((c) => !state.resolutions.has(c.id)).length;
  const counter = el("counter");
  const auto = state.autoAccepted || 0;
  const autoText = auto ? ` · ${auto} cells agreed, no decision needed` : "";
  counter.textContent = (open ? `${open} decisions left` : "every row decided") + autoText;
  counter.className = "counter " + (open ? "locked" : "done");
  el("fill").disabled = open > 0 || (!state.cards.length && !auto);
  const bulk = el("fill-agreed");
  if (bulk) bulk.disabled = !state.cards.length && !auto;

  for (const card of state.cards) {
    const resolved = state.resolutions.get(card.id);
    const div = document.createElement("div");
    div.className = "card" + (resolved ? " resolved" : "");
    const who = document.createElement("div");
    who.className = "who";
    const left = document.createElement("span");
    left.textContent = card.name || card.label;
    const right = document.createElement("span");
    right.textContent = `${card.admNo} · ${card.kind}`;
    who.append(left, right);
    div.append(who);

    if (card.detail) {
      const d = document.createElement("div");
      d.className = "detail";
      d.textContent = card.detail;
      div.append(d);
    }

    const actions = document.createElement("div");
    actions.className = "actions";
    const add = (label, onClick, primary) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      if (primary) b.className = "primary";
      b.addEventListener("click", onClick);
      actions.append(b);
    };

    switch (card.kind) {
      case "disagree":
        add(`A: ${card.a}`, () => resolve(card.id, { action: "accept", value: card.a, actor: "human" }));
        add(`B: ${card.b}`, () => resolve(card.id, { action: "accept", value: card.b, actor: "human" }));
        break;
      case "low_confidence":
        add(`Use ${card.value}`, () => resolve(card.id, { action: "accept", value: card.value, actor: "human" }));
        break;
      case "absent":
        add("Mark absent", () => resolve(card.id, { action: "absent", actor: "human" }), true);
        break;
      case "blank":
      case "no_mark":
        add("Leave blank", () => resolve(card.id, { action: "blank", actor: "human" }), true);
        break;
      case "crossed_out":
        add(`Confirm ${card.value}`, () => resolve(card.id, { action: "accept", value: card.value, actor: "human" }), true);
        break;
      case "range_fail":
        break;
      case "arithmetic_mismatch":
        add("Components are right", () => resolve(card.id, { action: "ack", actor: "human" }), true);
        add("Sheet total is right", () => resolve(card.id, { action: "ack", actor: "human" }));
        break;
      case "unmapped_column":
        add("Skip this column", () => resolve(card.id, { action: "skip", actor: "human" }), true);
        break;
      default:
        for (const c of card.candidates || []) {
          add(`${c.name} (${c.admissionNo})`, () => resolve(card.id, { action: "pick", rosterIndex: c.index, actor: "human" }));
        }
        add("Skip this row", () => resolve(card.id, { action: "skip", actor: "human" }));
    }

    const typable = ["disagree", "low_confidence", "absent", "blank", "range_fail", "crossed_out"].includes(card.kind);
    if (typable) {
      const input = document.createElement("input");
      input.type = "number";
      input.placeholder = "type";
      input.min = "0";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Use typed";
      btn.addEventListener("click", () => {
        const v = Number(input.value);
        if (input.value !== "" && Number.isFinite(v)) resolve(card.id, { action: "accept", value: v, actor: "human" });
      });
      actions.append(input, btn);
    }

    if (resolved) {
      const tag = document.createElement("span");
      tag.textContent = resolved.action + (resolved.value !== undefined ? ` ${resolved.value}` : "");
      tag.style.color = "#1f6b2b";
      tag.style.fontSize = "12px";
      actions.append(tag);
    }

    div.append(actions);
    review.append(div);
  }
}

function decisionsForGrid() {
  const out = [];
  const labels = new Map(state.sheet.components.map((c) => [c.key, c.label]));
  for (const pair of state.pairs) {
    const matched = state.rec.decisions.find((d) => String(d.sheetRow.admNo) === String(pair.admNo));
    if (!matched || matched.status !== "matched") continue;
    for (const [comp, cell] of Object.entries(pair.cells)) {
      const label = labels.get(comp);
      if (!label) continue;
      const crossed = pair.rowA && pair.rowA.marks[comp] && pair.rowA.marks[comp].crossed_out;
      const resolution = state.resolutions.get("cell|" + pair.admNo + "|" + comp);
      if (cell.status === "agreed" && !crossed) {
        out.push({ admNo: pair.admNo, componentLabel: label, value: cell.value });
      } else if (resolution && resolution.action === "accept") {
        out.push({ admNo: pair.admNo, componentLabel: label, value: resolution.value });
      }
    }
  }
  return out;
}

// --- export ----------------------------------------------------------------

function download(name, rows) {
  const csv = rows.map((row) => row.map((v) => `"${String(v === undefined || v === null ? "" : v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
}

function exportRows() {
  const rows = [["Admission No","Roll No","Name","Component","Max","Marks","Status","Check","Source","Confirmed By","Confirmed At"]];
  if (state.flow === "fill" && state.plan) {
    const byCell = new Map();
    for (const c of state.plan.checks) if (c.comp) byCell.set(`${c.admNo}|${c.label}`, c);
    for (const w of state.writes) {
      if (!w.ok) continue;
      const check = byCell.get(`${w.admNo}|${w.componentLabel}`);
      rows.push([w.admNo, "", "", w.componentLabel, "", w.after,
        check ? "unverified" : "verified", check ? check.reason : "", "photo", check ? "" : "two readers agreed", ""]);
    }
    for (const c of state.plan.checks) {
      if (c.written) continue;
      rows.push([c.admNo, "", c.name || "", c.label, "", "", "not written", c.reason, "photo", "", ""]);
    }
    return rows;
  }
  for (const card of state.cards) {
    if (!card.comp) continue;
    const r = state.resolutions.get(card.id);
    rows.push([card.admNo, "", card.name || "", card.label, "",
      r && r.value !== undefined ? r.value : "", r ? r.action : "unresolved", "", "photo",
      r ? r.actor : "", r ? new Date().toISOString() : ""]);
  }
  return rows;
}

el("export").addEventListener("click", () => {
  download(`${el("sheet").value}-markslist.csv`, exportRows());
  el("fill-status").textContent = state.flow === "fill"
    ? `MarksList exported with a Check column: ${state.checks.length} cells marked as needing a check.`
    : "MarksList CSV exported.";
});

el("export-checks").addEventListener("click", () => {
  const rows = [["Admission No","Name","Component","Written","Reason","Reader A","Reader B"]];
  for (const c of state.checks) {
    rows.push([c.admNo, c.name || "", c.label || "", c.written ? c.value : "", c.reason, c.a === undefined ? "" : c.a, c.b === undefined ? "" : c.b]);
  }
  download(`${el("sheet").value}-check-list.csv`, rows);
  el("fill-status").textContent = `Check list exported: ${state.checks.length} cells.`;
});

// --- buttons ---------------------------------------------------------------

el("accept-agreed").addEventListener("click", () => {
  const resolved = acceptAllAgreed();
  const left = state.cards.filter((c) => !state.resolutions.has(c.id)).length;
  el("fill-status").textContent = resolved
    ? `${resolved} accepted in one go. ${left} still need you: the ones where the readers disagreed, a cell was crossed out, a name was ambiguous or a total did not add up.`
    : "Nothing to accept in bulk: every remaining card is a real conflict.";
});

el("fill-agreed").addEventListener("click", () => {
  acceptAllAgreed();
  el("fill").disabled = false;
  el("fill").click();
  const left = state.cards.filter((c) => !state.resolutions.has(c.id)).length;
  if (left) el("fill-status").textContent += ` ${left} cells still waiting on a decision and were not written.`;
});

el("run").addEventListener("click", run);

el("flow").addEventListener("change", () => {
  state.flow = el("flow").value;
  el("run").textContent = state.flow === "fill" ? "Read and fill" : "Read, then decide";
  el("fill-status").textContent = "";
  if (state.sheet) run();
});

el("grid").addEventListener("change", () => {
  const [subject, section] = el("grid").value.split("|");
  el("frame").src = `../replica/index.html?subject=${subject}&section=${section}&view=all`;
});

el("fill").addEventListener("click", () => {
  const { frame, G, grid } = openGrid();
  if (!grid) {
    el("fill-status").textContent = "This grid's columns are not mapped yet. Open map.html, map them once, then come back.";
    return;
  }
  const open = grid.components.map((c) => c.label);
  const all = decisionsForGrid();
  const ready = all.filter((d) => open.includes(d.componentLabel));
  const waiting = all.length - ready.length;
  const { writes, skipped } = G.writeMarks(grid, ready);
  const verified = G.verify(writes);
  G.highlight(verified.filter((w) => w.ok));
  state.writes = verified;
  const replica = frame.contentWindow && frame.contentWindow.MarkslensReplica;
  if (replica && typeof replica.refreshStatus === "function") replica.refreshStatus();
  el("fill-status").textContent =
    `${verified.filter((w) => w.ok).length} cells written and read back for ${open.join(", ")}, ${skipped.length} skipped, ` +
    `${waiting} waiting for their component's grid. Not saved: the teacher presses Save.`;
  el("revert").disabled = false;
});

el("revert").addEventListener("click", () => {
  const { frame, G } = openGrid();
  G.revert(state.writes);
  G.clearChecks(frame.contentDocument);
  el("fill-status").textContent = "Reverted.";
  el("revert").disabled = true;
});

// Save is not blocked. It says what it saved and what is still unchecked.
el("frame").addEventListener("load", () => {
  const { frame, G } = openGrid();
  if (!frame.contentDocument) return;
  G.installSaveGuard(frame.contentDocument, () => {
    state.saved = true;
    const open = state.flow === "fill" ? state.checks.length : state.cards.filter((c) => !state.resolutions.has(c.id)).length;
    el("fill-status").textContent = open
      ? `Saved. ${open} cells are still unverified and are kept in the check list and in the MarksList export.`
      : "Saved. Nothing was left unchecked.";
  });
});

// A class list for the grid can come from the page's own query, so a real
// register can be run against its own students without their names in the repo.
const pageQuery = new URLSearchParams(location.search);
if (pageQuery.get("roster")) {
  const [subject, section] = el("grid").value.split("|");
  el("frame").src = `../replica/index.html?subject=${subject}&section=${section}&view=all&roster=${encodeURIComponent(pageQuery.get("roster"))}`;
}

fillSheetSelect();
el("frame").addEventListener("load", async () => {
  await run();
  const params = new URLSearchParams(location.search);
  if (params.get("autofill") && state.flow === "strict") window.__autofill();
});

// Screenshot and test hook: resolve every card with its default and fill.
window.__autofill = () => {
  for (const card of state.cards) {
    if (state.resolutions.has(card.id)) continue;
    const pick = {
      disagree: { action: "accept", value: card.a, actor: "human" },
      low_confidence: { action: "accept", value: card.value, actor: "human" },
      crossed_out: { action: "accept", value: card.value, actor: "human" },
      absent: { action: "absent", actor: "human" },
      blank: { action: "blank", actor: "human" },
      no_mark: { action: "blank", actor: "human" },
      range_fail: { action: "skip", actor: "human" },
      arithmetic_mismatch: { action: "ack", actor: "human" },
      unmapped_column: { action: "skip", actor: "human" }
    }[card.kind] || { action: "skip", actor: "human" };
    state.resolutions.set(card.id, pick);
  }
  renderStrict();
  el("fill").click();
};
