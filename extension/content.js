// The panel that sits on the ERP page. It reads the roster, fills decided marks
// and stops. It has no login, no key and no path that clicks Save.

(function () {
  const G = globalThis.MarkslensGrid;
  if (!G) return;

  let grid = G.findGrid(document);
  let lastWrites = [];
  let savePressed = null;
  let raw = null;
  let mapping = {};
  let mappingLabels = {};
  let savedSignature = null;

  // chrome.storage inside the extension, localStorage when the same panel runs
  // in a plain page for testing
  const shared = globalThis.MarkslensMappingStore;
  const store = shared ? {
    read(cb) { shared.all(cb); },
    write(all, cb) {
      const keys = Object.keys(all);
      if (!keys.length) { if (cb) cb(); return; }
      let left = keys.length;
      keys.forEach((k) => shared.set(k, all[k], () => { left -= 1; if (!left && cb) cb(); }));
    }
  } : {
    read(cb) {
      try {
        if (globalThis.chrome && chrome.storage && chrome.storage.local) {
          chrome.storage.local.get(["mappings"], (r) => cb((r && r.mappings) || {}));
          return;
        }
      } catch (err) { /* fall through to localStorage */ }
      let out = {};
      try { out = JSON.parse(localStorage.getItem("markslens.mappings.v1") || "{}"); } catch (err) { out = {}; }
      cb(out);
    },
    write(all, cb) {
      try {
        if (globalThis.chrome && chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ mappings: all }, () => cb && cb());
          return;
        }
      } catch (err) { /* fall through */ }
      localStorage.setItem("markslens.mappings.v1", JSON.stringify(all));
      if (cb) cb();
    }
  };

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

  G.installSaveGuard(document, (info) => {
    savePressed = info;
    setStatus("Save pressed by the teacher. The extension did nothing.");
  });

  const panel = document.createElement("div");
  panel.id = "markslens-panel";
  panel.innerHTML = `
    <style>
      #markslens-panel { position: fixed; right: 16px; bottom: 16px; width: 320px; z-index: 2147483000;
        font: 13px/1.4 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #14202e;
        background: #fff; border: 1px solid #cfd8e3; border-radius: 10px; box-shadow: 0 8px 28px rgba(16,24,40,.18); }
      #markslens-panel h2 { font-size: 13px; margin: 0; padding: 10px 12px; background: #eef3fa;
        border-bottom: 1px solid #dde5ef; border-radius: 10px 10px 0 0; display: flex; justify-content: space-between; }
      #markslens-panel .body { padding: 10px 12px; }
      #markslens-panel .row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
      #markslens-panel .k { color: #66748a; }
      #markslens-panel textarea { width: 100%; height: 68px; font: 11px/1.35 ui-monospace, Menlo, monospace;
        border: 1px solid #d5dde8; border-radius: 6px; padding: 6px; box-sizing: border-box; }
      #markslens-panel button { font: inherit; border: 1px solid #cfd8e3; background: #f7f9fc; border-radius: 6px;
        padding: 6px 10px; cursor: pointer; }
      #markslens-panel button.primary { background: #1f5fbf; border-color: #1f5fbf; color: #fff; font-weight: 600; }
      #markslens-panel .actions { display: flex; gap: 8px; margin-top: 8px; }
      #markslens-panel .status { margin-top: 8px; font-size: 12px; color: #40506a; min-height: 16px; }
      #markslens-panel .map { border-top: 1px solid #e6ecf3; margin-top: 8px; padding-top: 8px; }
      #markslens-panel .maptitle { font-size: 12px; color: #8a6d1f; margin-bottom: 6px; }
      #markslens-panel .maprow { display: grid; grid-template-columns: 1fr 122px; gap: 6px; align-items: center;
        margin-bottom: 4px; font-size: 12px; }
      #markslens-panel .maprow span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      #markslens-panel select { font: inherit; font-size: 11px; padding: 3px 4px; border: 1px solid #d5dde8;
        border-radius: 5px; background: #fff; width: 100%; }
      #markslens-panel .note { margin-top: 8px; font-size: 11.5px; color: #8a6d1f; background: #fff6dd;
        border: 1px solid #eedcae; border-radius: 6px; padding: 6px 8px; }
    </style>
    <h2><span>Marks capture</span><span id="ml-close" style="cursor:pointer">×</span></h2>
    <div class="body">
      <div class="row"><span class="k">Grid</span><span id="ml-grid">-</span></div>
      <div class="row"><span class="k">Roster</span><span id="ml-roster">-</span></div>
      <div class="row"><span class="k">Components</span><span id="ml-comps">-</span></div>
      <div class="row"><span class="k">Save pressed</span><span id="ml-save">not yet</span></div>
      <textarea id="ml-json" placeholder='[{"admNo":"2241","componentLabel":"Conceptual Understanding","value":4}]'></textarea>
      <div class="map" id="ml-map" hidden>
        <div class="maptitle">This grid's headers are new. Map them once:</div>
        <div id="ml-map-rows"></div>
        <div class="actions">
          <button class="primary" id="ml-map-save">Save mapping</button>
          <span id="ml-map-state" class="status"></span>
        </div>
      </div>
      <div class="actions">
        <button class="primary" id="ml-fill">Fill decided marks</button>
        <button id="ml-revert">Revert</button>
        <button id="ml-export">Export MarksList</button>
      </div>
      <div class="status" id="ml-status"></div>
      <div class="note">This panel never logs in, never presses Save, and never writes a column it did not identify.</div>
    </div>`;
  document.documentElement.appendChild(panel);

  const $ = (id) => panel.querySelector(id);
  function setStatus(text) { $("#ml-status").textContent = text; }

  function applyStoredMapping() {
    raw = raw || G.rawGrid(document);
    if (!raw) return false;
    let done = false;
    store.read((all) => {
      const saved = all[raw.signature];
      if (!saved) return;
      const mapped = G.applyMapping(raw, saved.mapping, saved.labels);
      if (!mapped) return;
      grid = mapped;
      mapping = { ...saved.mapping };
      mappingLabels = { ...saved.labels };
      savedSignature = raw.signature;
      done = true;
    });
    return done;
  }

  function refresh() {
    grid = G.findGrid(document);
    if (!grid) {
      if (!applyStoredMapping()) {
        $("#ml-grid").textContent = "headers not recognised";
        $("#ml-roster").textContent = "-";
        $("#ml-comps").textContent = "-";
        renderMapping();
        setStatus("Nothing is written until these columns are mapped.");
        return;
      }
    }
    $("#ml-map").hidden = true;
    const roster = G.readRoster(grid);
    $("#ml-grid").textContent = grid.ambiguous ? "found, ambiguous" : "found";
    $("#ml-roster").textContent = roster.length + " students";
    $("#ml-comps").textContent = grid.components.length + " columns";
  }

  // ---- one-time mapping, inside the panel ----
  function renderMapping() {
    raw = raw || G.rawGrid(document);
    if (!raw) { $("#ml-map").hidden = true; return; }
    const box = $("#ml-map-rows");
    box.textContent = "";
    if (!Object.keys(mapping).length) mapping = G.suggestMapping(raw);
    raw.labels.forEach((label, index) => {
      const row = document.createElement("div");
      row.className = "maprow";
      const name = document.createElement("span");
      name.textContent = label || `column ${index + 1}`;
      name.title = label;
      const select = document.createElement("select");
      for (const [value, text] of FIELDS) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        if ((mapping[index] || "") === value) option.selected = true;
        select.appendChild(option);
      }
      select.addEventListener("change", () => {
        if (select.value) mapping[index] = select.value;
        else delete mapping[index];
        $("#ml-map-state").textContent = "";
      });
      row.append(name, select);
      box.appendChild(row);
    });
    $("#ml-map").hidden = false;
  }

  function saveMapping() {
    if (!raw) raw = G.rawGrid(document);
    const mapped = G.applyMapping(raw, mapping, mappingLabels);
    if (!mapped) {
      $("#ml-map-state").textContent = "Pick the student column and at least one marks column.";
      return false;
    }
    store.read((all) => {
      all[raw.signature] = { mapping, labels: mappingLabels, savedAt: new Date().toISOString() };
      store.write(all, () => {
        grid = mapped;
        savedSignature = raw.signature;
        $("#ml-map-state").textContent = "Saved for this grid.";
        $("#ml-grid").textContent = "found (mapped)";
        $("#ml-roster").textContent = G.readRoster(mapped).length + " students";
        $("#ml-comps").textContent = mapped.components.length + " columns";
        $("#ml-map").hidden = true;
        setStatus("Mapped. This grid will not ask again.");
      });
    });
    return true;
  }

  $("#ml-map-save").addEventListener("click", () => saveMapping());

  // ---- MarksList export from inside the panel ----
  function marksListCsv() {
    if (!grid) return "";
    const roster = G.readRoster(grid);
    const written = new Map(lastWrites.map((w) => [String(w.admNo) + "|" + w.componentLabel, w.after]));
    const labels = grid.components.map((c) => c.label);
    const head = ["Admission No", "Roll No", "Name", ...labels];
    const lines = [head.join(",")];
    const safe = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    for (const row of roster) {
      const cells = labels.map((label) => {
        const key = String(row.admissionNo) + "|" + label;
        return written.has(key) ? written.get(key) : "";
      });
      lines.push([row.admissionNo, row.rollNo, row.name, ...cells].map(safe).join(","));
    }
    return lines.join("\n");
  }

  $("#ml-export").addEventListener("click", () => {
    const csv = marksListCsv();
    if (!csv) { setStatus("No grid to export."); return; }
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "markslist.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const rows = csv.split("\n").length - 1;
    setStatus(`MarksList exported: ${rows} rows, ${grid.components.length} components.`);
    globalThis.__markslensCsv = csv;
  });

  $("#ml-fill").addEventListener("click", () => {
    let decisions;
    try {
      decisions = JSON.parse($("#ml-json").value || "[]");
    } catch (err) {
      setStatus("Decisions are not valid JSON.");
      return;
    }
    if (!grid) { setStatus("No grid found."); return; }
    const { writes, skipped } = G.writeMarks(grid, decisions);
    const verified = G.verify(writes);
    G.highlight(verified.filter((w) => w.ok));
    lastWrites = verified;
    const failed = verified.filter((w) => !w.ok).length;
    setStatus(`Wrote ${verified.length - failed}, verified ${verified.length - failed}, skipped ${skipped.length}, failed ${failed}.`);
  });

  $("#ml-revert").addEventListener("click", () => {
    if (!lastWrites.length) { setStatus("Nothing to revert."); return; }
    G.revert(lastWrites);
    setStatus(`Reverted ${lastWrites.length} cells.`);
    lastWrites = [];
  });

  $("#ml-close").addEventListener("click", () => panel.remove());

  const observer = new MutationObserver(() => {
    $("#ml-save").textContent = savePressed ? savePressed.at.slice(11, 19) : "not yet";
  });
  observer.observe(document.body, { childList: true, subtree: true });

  refresh();
  setInterval(refresh, 2000);

  globalThis.__markslens = {
    get grid() { return grid; },
    get writes() { return lastWrites; },
    get mapping() { return mapping; },
    saveMapping,
    exportCsv() { return marksListCsv(); },
    setMapping(next) { mapping = { ...next }; renderMapping(); }
  };
})();
