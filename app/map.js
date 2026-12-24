// One-time column mapping for an ERP we have not seen before.
// The mapping is stored per grid signature (the header row text and width), so
// the second time a teacher opens the same grid nothing is asked.

const FIELDS = [
  ["", "Ignore this column"],
  ["admission", "Admission number"],
  ["roll", "Roll number"],
  ["name", "Student name"],
  ["component", "A marks component"],
  ["absent", "Is absent"],
  ["leave", "Leave type"],
  ["total_fa", "Total FA"],
  ["written_test", "Written test"],
  ["total", "Total"],
  ["grade", "Grade"],
  ["gp", "Grade point"]
];

const STORE = globalThis.MarkslensMappingStore;
const state = { raw: null, mapping: {}, labels: {}, saved: null };

function el(id) { return document.getElementById(id); }

function readStore() {
  const all = STORE.allSync();
  return all || {};
}

function writeStore(store) {
  const record = store[state.raw.signature];
  if (record) STORE.set(state.raw.signature, record);
}

function sampleValues(raw, index, count = 4) {
  const rows = [...raw.table.rows];
  const start = rows.indexOf(raw.headRow) + 1;
  const out = [];
  for (let i = start; i < rows.length && out.length < count; i += 1) {
    const cell = rows[i].cells[index];
    const input = cell && cell.querySelector("input");
    const text = input ? input.value : (cell ? cell.textContent.trim() : "");
    if (text) out.push(text);
  }
  return out;
}

function render() {
  const rows = el("rows");
  rows.textContent = "";
  state.raw.labels.forEach((label, index) => {
    const tr = document.createElement("tr");
    const field = state.mapping[index] || "";
    if (!field) tr.className = "row-off";

    const labelTd = document.createElement("td");
    labelTd.className = "label";
    labelTd.textContent = label || `(column ${index + 1})`;

    const sampleTd = document.createElement("td");
    sampleTd.className = "sample";
    sampleTd.textContent = sampleValues(state.raw, index).join(", ") || "-";

    const selectTd = document.createElement("td");
    const select = document.createElement("select");
    for (const [value, text] of FIELDS) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      if (value === field) option.selected = true;
      select.appendChild(option);
    }
    select.addEventListener("change", () => {
      if (select.value) state.mapping[index] = select.value;
      else delete state.mapping[index];
      if (select.value !== "component") delete state.labels[index];
      render();
      updateStatus();
    });
    selectTd.appendChild(select);

    if (field === "component") {
      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.placeholder = "component name as the sheet shows it";
      nameInput.value = state.labels[index] || label;
      nameInput.addEventListener("input", () => { state.labels[index] = nameInput.value; });
      selectTd.appendChild(nameInput);
    }

    tr.append(labelTd, sampleTd, selectTd);
    rows.appendChild(tr);
  });
  updateStatus();
}

function currentGrid() {
  return globalThis.MarkslensGrid.applyMapping(state.raw, state.mapping, state.labels);
}

function updateStatus() {
  const grid = currentGrid();
  const notice = el("notice");
  notice.textContent = "";
  if (!grid) {
    const missing = [];
    const hasId = ["admission", "roll", "name"].some((f) => Object.values(state.mapping).includes(f));
    if (!hasId) missing.push("which column identifies the student");
    if (!Object.values(state.mapping).includes("component")) missing.push("which columns hold the marks");
    const box = document.createElement("div");
    box.className = "warn-note";
    box.textContent = "Not readable yet: pick " + missing.join(" and ") + ". Nothing is written to the grid until this is saved.";
    notice.appendChild(box);
    el("save").disabled = true;
    el("status").textContent = "";
    return;
  }
  const box = document.createElement("div");
  box.className = "ok-note";
  const roster = globalThis.MarkslensGrid.readRoster(grid);
  box.textContent = `Readable: ${grid.components.length} marks columns (${grid.components.map((c) => c.label).join(", ")}) and ${roster.length} rows. `
    + `Student column: ${["admission", "roll", "name"].filter((f) => grid.map[f] !== undefined).map((f) => f.replace("_", " ")).join(" + ")}.`;
  notice.appendChild(box);
  el("save").disabled = false;
  el("status").textContent = "Saving keeps this mapping for this grid, so the next sheet from the same ERP asks nothing.";
}

function save() {
  const grid = currentGrid();
  if (!grid) return;
  const store = readStore();
  store[state.raw.signature] = {
    mapping: state.mapping,
    labels: state.labels,
    site: location.host || "local",
    savedAt: new Date().toISOString()
  };
  writeStore(store);
  state.saved = store[state.raw.signature];
  el("state-pill").textContent = "mapping saved for this grid";
  const status = el("status");
  status.textContent = `Saved. Signature ${state.raw.signature.slice(0, 46)}... Next time this grid opens, these ${grid.components.length} marks columns are read without asking.`;
  status.style.color = "#1f6b2b";
}

function start() {
  const frame = el("frame");
  const run = () => {
    const doc = frame.contentDocument;
    const raw = globalThis.MarkslensGrid.rawGrid(doc);
    if (!raw) { el("status").textContent = "No table found on the page."; return; }
    state.raw = raw;
    const store = readStore();
    const saved = store[raw.signature];
    el("grid-meta").textContent = `${raw.labels.length} columns: ${raw.labels.join(" | ")}`;
    if (saved) {
      state.mapping = { ...saved.mapping };
      state.labels = { ...saved.labels };
      el("state-pill").textContent = "mapping already saved for this grid";
      el("notice").textContent = "";
    } else {
      state.mapping = globalThis.MarkslensGrid.suggestMapping(raw);
      state.labels = {};
      el("state-pill").textContent = "headers not recognised";
    }
    render();
    if (new URLSearchParams(location.search).get("autosave") === "1") {
      el("save").click();
    }
  };
  if (frame.contentDocument && frame.contentDocument.readyState === "complete" && frame.contentDocument.querySelector("table")) run();
  else frame.addEventListener("load", run);
}

el("save").addEventListener("click", save);
el("reset").addEventListener("click", () => {
  if (!state.raw) return;
  const store = readStore();
  delete store[state.raw.signature];
  writeStore(store);
  state.saved = null;
  el("state-pill").textContent = "no mapping saved for this grid";
  el("status").textContent = "Mapping forgotten for this grid.";
  el("status").style.color = "";
});
start();
