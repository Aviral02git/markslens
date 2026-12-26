// Confirm screen: two readers, validation, reconciliation, and a human on every
// exception. Nothing here writes to the grid until every row has a decision.

import { compareSheets } from "../src/agree.js";
import { reconcile } from "../src/match.js";
import { checkArithmetic, checkRanges } from "../src/validate.js";
import { readerFromTruth, rosterFromTruth } from "../src/stub-readers.js";
import { SUBJECTS } from "../replica/config.js";

const SHEETS = ["sheet-01","sheet-02","sheet-03","sheet-04","sheet-05","sheet-06",
  "sheet-07","sheet-08","sheet-09","sheet-10","sheet-11","sheet-12","sheet-13"];

const el = (id) => document.getElementById(id);
const state = { sheet: null, pairs: [], cards: [], resolutions: new Map(), writes: [],
  rosterExtra: [{ admissionNo: "9001", rollNo: "90", name: "Ira Menon" },
                { admissionNo: "9004", rollNo: "91", name: "Neel Kapoor" }] };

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

async function run() {
  const id = el("sheet").value;
  const sheet = await (await fetch(`../eval/truth/${id}.json`)).json();
  state.sheet = sheet;
  el("sheet-img").src = `../eval/sheets/${id}.png`;
  el("sheet-meta").textContent =
    `${sheet.header.subject} · ${sheet.header.section} · ${sheet.components.length} components · ${sheet.rows.length} rows`;
  el("reader-a").textContent = "stub A";
  el("reader-b").textContent = "stub B";

  const readerA = readerFromTruth(sheet, { seed: 1000 + sheet.seed });
  const readerB = readerFromTruth(sheet, { seed: 7000 + sheet.seed, errorRate: 0.07 });
  state.pairs = compareSheets(readerA, readerB);

  const sheetRows = sheet.rows.map((r, i) => ({ index: i, admNo: String(r.admNo), name: r.name }));
  state.rec = reconcile(sheetRows, rosterFromTruth(sheet, state.rosterExtra));

  const frame = el("frame");
  const [gridSubject] = el("grid").value.split("|");
  // what the subject offers, not just the one column that happens to be open
  const gridLabels = (SUBJECTS[gridSubject] || []).map((c) => c.label);

  state.resolutions = new Map();
  state.autoAccepted = 0;
  state.cards = buildCards(sheet, gridLabels);
  render();
}

// Statuses where the two readers already agree, so no human input is needed.
const AUTO_STATUS = new Set(["agreed", "absent", "blank"]);

// Cards a bulk accept may resolve on the teacher's behalf: the readers agreed
// and only the readers' own confidence was short, or the cell is empty.
// A crossed-out entry, a real conflict, an ambiguous name and a wrong total all
// stay with the human, because a default there would be a guess.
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
  render();
  return resolved;
}

function buildCards(sheet, gridLabels) {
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

    const flags = sheetRow ? [...checkArithmetic(sheetRow, sheet.components), ...checkRanges(sheetRow, sheet.components)] : [];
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
      if (!gridLabels.includes(label)) {
        cards.push({ id: "unmapped|" + pair.admNo + "|" + comp, kind: "unmapped_column",
          admNo: pair.admNo, comp, label, name: displayName,
          detail: "This column is not in the open grid, so nothing is written for it." });
        continue;
      }
      const crossed = pair.rowA && pair.rowA.marks[comp] && pair.rowA.marks[comp].crossed_out;
      // Both readers agreeing is the decision. A dash or a blank they both see is
      // the same kind of agreement, so those cells never reach the teacher either.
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
  render();
}

function render() {
  const review = el("review");
  review.replaceChildren();
  const open = state.cards.filter((c) => !state.resolutions.has(c.id)).length;
  const counter = el("counter");
  const auto = state.autoAccepted || 0;
  const autoText = auto ? ` · ${auto} cells agreed, no decision needed` : "";
  counter.textContent = (open ? `${open} decisions left` : "every row decided") + autoText;
  counter.className = "counter " + (open ? "locked" : "done");
  // The strict button needs every card decided. The bulk button does not: it
  // writes what is settled and says how many cells are still waiting.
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

// Every cell that may be written: agreed cells need no human, the rest need a
// resolution that says accept.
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
el("grid").addEventListener("change", () => {
  const [subject, section] = el("grid").value.split("|");
  el("frame").src = `../replica/index.html?subject=${subject}&section=${section}`;
});

el("fill").addEventListener("click", () => {
  const frame = el("frame");
  const G = window.MarkslensGrid;
  const store = window.MarkslensMappingStore;
  const grid = store ? store.gridFor(frame.contentDocument, G) : G.findGrid(frame.contentDocument);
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
  window.MarkslensGrid.revert(state.writes);
  el("fill-status").textContent = "Reverted.";
  el("revert").disabled = true;
});

el("export").addEventListener("click", () => {
  const rows = [["Admission No","Roll No","Name","Component","Max","Marks","Status","Source","Confirmed By","Confirmed At"]];
  for (const card of state.cards) {
    if (!card.comp) continue;
    const r = state.resolutions.get(card.id);
    rows.push([card.admNo, "", card.name || "", card.label, "",
      r && r.value !== undefined ? r.value : "", r ? r.action : "unresolved", "photo",
      r ? r.actor : "", r ? new Date().toISOString() : ""]);
  }
  const csv = rows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `${el("sheet").value}-markslist.csv`;
  a.click();
  el("fill-status").textContent = "MarksList CSV exported.";
});

// Screenshot and test hook: resolve every card with its default and fill. Used
// only for captures and the harness, and the UI says so when it runs.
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
  render();
  el("fill").click();
};

fillSheetSelect();
el("frame").addEventListener("load", async () => {
  await run();
  if (new URLSearchParams(location.search).get("autofill")) {
    el("mode").textContent = "stub readers · auto-filled for this capture";
    window.__autofill();
  }
});
