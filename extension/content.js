// The panel that sits on the ERP page. It reads the roster, fills decided marks
// and stops. It has no login, no key and no path that clicks Save.

(function () {
  const G = globalThis.MarkslensGrid;
  if (!G) return;

  let grid = G.findGrid(document);
  let lastWrites = [];
  let savePressed = null;
  let mapping = null;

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
      <div class="actions">
        <button class="primary" id="ml-fill">Fill decided marks</button>
        <button id="ml-revert">Revert</button>
      </div>
      <div class="status" id="ml-status"></div>
      <div class="note">This panel never logs in, never presses Save, and never writes a column it did not identify.</div>
    </div>`;
  document.documentElement.appendChild(panel);

  const $ = (id) => panel.querySelector(id);
  function setStatus(text) { $("#ml-status").textContent = text; }

  function refresh() {
    grid = G.findGrid(document);
    if (!grid) {
      $("#ml-grid").textContent = "not found";
      $("#ml-roster").textContent = "-";
      $("#ml-comps").textContent = "-";
      setStatus("No marks grid found on this page. Use the file export instead.");
      return;
    }
    const roster = G.readRoster(grid);
    $("#ml-grid").textContent = grid.ambiguous ? "found, ambiguous" : "found";
    $("#ml-roster").textContent = roster.length + " students";
    $("#ml-comps").textContent = grid.components.length + " columns";
  }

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

  globalThis.__markslens = { get grid() { return grid; }, get writes() { return lastWrites; } };
})();
