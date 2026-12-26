// Replica ERP grid. A demonstration page: it looks like a school marks-entry
// grid, it is not one, and it says so on screen.

import { SUBJECTS, SESSIONS, STREAMS, CLASSES, SECTIONS, EXAMS, ORDER_BY } from "./config.js";
import { ROSTERS, EXISTING } from "./data.js";

const state = {
  session: "2026-27",
  stream: "General",
  klass: "8",
  section: "8-B",
  exam: "FA-2",
  orderBy: "Roll No",
  subject: "Mathematics",
  component: SUBJECTS.Mathematics[0].key,
  view: "single",
  rosterOverride: null,
  marks: {},          // key: `${subject}|${section}|${component}|${admNo}` -> value
  absent: {},         // key: `${subject}|${section}|${component}|${admNo}` -> bool
  leave: {}
};

const els = {
  banner: document.getElementById("replica-banner"),
  filters: document.getElementById("filters"),
  gridWrap: document.getElementById("grid-wrap"),
  save: document.getElementById("save"),
  toast: document.getElementById("toast"),
  viewToggle: document.getElementById("view-toggle"),
  status: document.getElementById("status")
};

function components() {
  return SUBJECTS[state.subject];
}

function roster() {
  // A class list handed in through ?roster=<url> replaces the demo list, so the
  // confirm screen can be run against a real register's own students without
  // putting their names in this repo.
  if (state.rosterOverride) return state.rosterOverride;
  return ROSTERS[`${state.subject}|${state.section}`] || [];
}

function markKey(componentKey, admNo) {
  return `${state.subject}|${state.section}|${componentKey}|${admNo}`;
}

function seedExisting() {
  for (const [k, byAdm] of Object.entries(EXISTING)) {
    const [subject, section, component] = k.split("|");
    for (const [admNo, value] of Object.entries(byAdm)) {
      state.marks[`${subject}|${section}|${component}|${admNo}`] = String(value);
    }
  }
}

function readMark(componentKey, admNo) {
  const key = markKey(componentKey, admNo);
  if (key in state.marks) return state.marks[key];
  const seeded = EXISTING[`${state.subject}|${state.section}|${componentKey}`];
  if (seeded && admNo in seeded) return String(seeded[admNo]);
  return "";
}

function setMark(componentKey, admNo, value) {
  state.marks[markKey(componentKey, admNo)] = value;
}

function selectEl(id, label, options, value) {
  const wrap = document.createElement("label");
  wrap.className = "filter";
  wrap.htmlFor = id;
  wrap.append(label);
  const sel = document.createElement("select");
  sel.id = id;
  sel.name = id;
  for (const opt of options) {
    const o = document.createElement("option");
    o.value = opt;
    o.textContent = opt;
    if (opt === value) o.selected = true;
    sel.append(o);
  }
  wrap.append(sel);
  return wrap;
}

function renderFilters() {
  els.filters.replaceChildren();
  els.filters.append(
    selectEl("session", "Session", SESSIONS, state.session),
    selectEl("stream", "Stream", STREAMS, state.stream),
    selectEl("klass", "Class", CLASSES, state.klass),
    selectEl("section", "Section", SECTIONS, state.section),
    selectEl("exam", "Exam", EXAMS, state.exam),
    selectEl("orderBy", "Order By", ORDER_BY, state.orderBy),
    selectEl("subject", "Subject", Object.keys(SUBJECTS), state.subject)
  );
  const compWrap = document.createElement("label");
  compWrap.className = "filter";
  compWrap.htmlFor = "component";
  compWrap.append("Component");
  const comp = document.createElement("select");
  comp.id = "component";
  comp.name = "component";
  for (const c of components()) {
    const o = document.createElement("option");
    o.value = c.key;
    o.textContent = c.label;
    if (c.key === state.component) o.selected = true;
    comp.append(o);
  }
  compWrap.append(comp);
  els.filters.append(compWrap);

  const viewWrap = document.createElement("label");
  viewWrap.className = "filter";
  viewWrap.append("View");
  const view = document.createElement("select");
  view.id = "view";
  view.name = "view";
  for (const [value, label] of [["single", "One component"], ["all", "All components"]]) {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = label;
    if (value === state.view) o.selected = true;
    view.append(o);
  }
  viewWrap.append(view);
  els.filters.append(viewWrap);

  els.filters.querySelectorAll("select").forEach((sel) => {
    sel.addEventListener("change", () => {
      const id = sel.id;
      if (id === "subject") {
        state.subject = sel.value;
        state.component = SUBJECTS[state.subject][0].key;
        if (!ROSTERS[`${state.subject}|${state.section}`]) {
          state.section = Object.keys(ROSTERS).find((k) => k.startsWith(state.subject + "|")).split("|")[1];
        }
      } else if (id === "component") {
        state.component = sel.value;
      } else if (id === "view") {
        state.view = sel.value;
      } else {
        state[id] = sel.value;
      }
      render();
    });
  });
}

function headerCell(text, attrs = {}) {
  const th = document.createElement("th");
  th.textContent = text;
  for (const [k, v] of Object.entries(attrs)) th.setAttribute(k, v);
  return th;
}

function inputCell(value, attrs, onInput, type = "text") {
  const td = document.createElement("td");
  const input = document.createElement("input");
  input.type = type;
  input.value = value;
  for (const [k, v] of Object.entries(attrs)) input.setAttribute(k, v);
  if (type === "checkbox") input.checked = !!value;
  input.addEventListener("input", () => onInput(input));
  input.addEventListener("change", () => onInput(input));
  td.append(input);
  return td;
}

function renderGrid() {
  const comps = components();
  const rows = roster();
  const single = state.view === "single";
  const active = comps.find((c) => c.key === state.component) || comps[0];

  const table = document.createElement("table");
  table.className = "grid";
  table.id = "marks-grid";
  const thead = document.createElement("thead");

  if (!single) {
    const groupRow = document.createElement("tr");
    groupRow.className = "group-row";
    groupRow.append(headerCell("", { colspan: "5" }));
    const compGroup = headerCell("Components", { colspan: String(comps.length) });
    compGroup.className = "group-head";
    groupRow.append(compGroup);
    groupRow.append(headerCell("", { colspan: "5" }));
    thead.append(groupRow);
  }

  const headRow = document.createElement("tr");
  headRow.append(
    headerCell("Admission No"),
    headerCell("Roll No"),
    headerCell("Name"),
    headerCell("Is Absent"),
    headerCell("Leave Type")
  );
  if (single) {
    headRow.append(headerCell(active.label));
  } else {
    for (const c of comps) headRow.append(headerCell(c.label));
  }
  headRow.append(
    headerCell("Total FA"),
    headerCell("Written Test"),
    headerCell("Total"),
    headerCell("Grade"),
    headerCell("GP")
  );
  thead.append(headRow);
  table.append(thead);

  const tbody = document.createElement("tbody");
  for (const s of rows) {
    const tr = document.createElement("tr");
    tr.dataset.admNo = s.admNo;
    const addText = (text, cls) => {
      const td = document.createElement("td");
      td.textContent = text;
      if (cls) td.className = cls;
      tr.append(td);
    };
    addText(s.admNo, "mono");
    addText(s.rollNo, "mono");
    addText(s.name);
    tr.append(inputCell(state.absent[markKey(active.key, s.admNo)] ? true : false,
      { name: `absent-${s.admNo}`, "data-field": "absent", "data-adm": s.admNo }, (el) => {
        state.absent[markKey(active.key, s.admNo)] = el.checked;
      }, "checkbox"));
    const leaveTd = document.createElement("td");
    const leave = document.createElement("select");
    leave.name = `leave-${s.admNo}`;
    leave.dataset.field = "leave";
    leave.dataset.adm = s.admNo;
    for (const v of ["", "Medical", "Family", "School duty"]) {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = v || "-";
      if ((state.leave[markKey(active.key, s.admNo)] || "") === v) o.selected = true;
      leave.append(o);
    }
    leave.addEventListener("change", () => {
      state.leave[markKey(active.key, s.admNo)] = leave.value;
    });
    leaveTd.append(leave);
    tr.append(leaveTd);

    const compsToRender = single ? [active] : comps;
    for (const c of compsToRender) {
      tr.append(inputCell(readMark(c.key, s.admNo), {
        name: `marks-${c.key}-${s.admNo}`,
        "data-field": "marks",
        "data-component": c.key,
        "data-adm": s.admNo,
        "data-max": String(c.max),
        inputmode: "numeric",
        autocomplete: "off"
      }, (el) => setMark(c.key, s.admNo, el.value)));
    }

    // totals and derived columns are read-only, and the tool never writes them
    const values = comps.map((c) => readMark(c.key, s.admNo)).filter((v) => v !== "");
    const sum = values.reduce((a, v) => a + (Number(v) || 0), 0);
    addText(values.length ? String(sum) : "", "ro");
    addText("", "ro");
    addText("", "ro");
    addText("", "ro");
    addText("", "ro");
    tbody.append(tr);
  }
  table.append(tbody);
  els.gridWrap.replaceChildren(table);
}

function renderStatus() {
  const rows = roster();
  // Count the columns on screen: one component in the single view, every
  // component in the all view, so the header never says 11 after 61 cells went in.
  const shown = state.view === "all" ? components() : components().filter((c) => c.key === state.component);
  let filled = 0;
  for (const s of rows) for (const c of shown) if (readMark(c.key, s.admNo) !== "") filled += 1;
  els.status.textContent = `${state.subject} ${state.section} · ${state.exam} · ${rows.length} students · ${filled} marks filled · ${components().length} components`;
}

// The confirm screen writes into this grid from outside, so it needs a way to
// ask the header to recount what is filled. Without this the count stays at
// whatever it was when the page loaded, which reads as if nothing was written.
window.MarkslensReplica = { refreshStatus: renderStatus };

function render() {
  renderFilters();
  renderGrid();
  renderStatus();
}

// A framework-style re-render: inputs are controlled, so a raw .value assignment
// is undone here. The extension must use the native setter plus input events.
setInterval(() => {
  for (const input of document.querySelectorAll('#marks-grid input[data-field="marks"]')) {
    const adm = input.dataset.adm;
    const comp = input.dataset.component;
    const want = readMark(comp, adm);
    if (input.value !== want) input.value = want;
  }
}, 1200);

els.save.addEventListener("click", () => {
  els.toast.hidden = false;
  els.toast.textContent = "Saved (replica). Nothing left this page.";
  setTimeout(() => { els.toast.hidden = true; }, 2600);
});

// demo and test conveniences: ?subject=Science&section=9-A&view=all&component=notebook
const q = new URLSearchParams(location.search);
if (q.get("subject") && SUBJECTS[q.get("subject")]) state.subject = q.get("subject");
if (q.get("section") && ROSTERS[state.subject + "|" + q.get("section")]) state.section = q.get("section");
if (q.get("view") === "all" || q.get("view") === "single") state.view = q.get("view");
if (q.get("component") && components().some((c) => c.key === q.get("component"))) state.component = q.get("component");
if (q.get("section")) state.klass = q.get("section").split("-")[0];

if (q.get("roster")) {
  const list = await (await fetch(q.get("roster"))).json();
  state.rosterOverride = list.map((r, i) => ({
    admNo: String(r.admissionNo || r.admNo || ""), rollNo: String(i + 1), name: r.name || ""
  })).filter((r) => r.admNo);
  state.section = q.get("section") || state.section;
}

seedExisting();
render();

// expose for the test harness
window.__replica = { state, readMark, markKey, render };
