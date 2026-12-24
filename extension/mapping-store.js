// One store for column mappings, shared by the panel, the mapping screen and
// the confirm screen, so a teacher maps a grid once and every surface agrees.
//
// chrome.storage.local inside the extension; localStorage on a plain page.

(function () {
  const KEY = "markslens.mappings.v1";
  const hasChrome = () => {
    try { return Boolean(globalThis.chrome && chrome.storage && chrome.storage.local); }
    catch (err) { return false; }
  };

  function readLocal() {
    try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (err) { return {}; }
  }

  function writeLocal(all) {
    localStorage.setItem(KEY, JSON.stringify(all));
  }

  function all(cb) {
    if (hasChrome()) {
      chrome.storage.local.get(["mappings"], (r) => cb((r && r.mappings) || {}));
      return;
    }
    cb(readLocal());
  }

  // Synchronous read, for the page surfaces that must decide before painting.
  function allSync() {
    if (hasChrome()) return null;
    return readLocal();
  }

  function getSync(signature) {
    const store = allSync();
    return store ? store[signature] || null : null;
  }

  function get(signature, cb) {
    all((store) => cb(store[signature] || null));
  }

  function set(signature, record, cb) {
    all((store) => {
      store[signature] = record;
      if (hasChrome()) chrome.storage.local.set({ mappings: store }, () => cb && cb(record));
      else { writeLocal(store); if (cb) cb(record); }
    });
  }

  function remove(signature, cb) {
    all((store) => {
      delete store[signature];
      if (hasChrome()) chrome.storage.local.set({ mappings: store }, () => cb && cb());
      else { writeLocal(store); if (cb) cb(); }
    });
  }

  // The grid for a document, using a saved mapping when the header vocabulary
  // does not recognise it. Returns null when neither route works.
  function gridFor(doc, gridApi) {
    const G = gridApi || globalThis.MarkslensGrid;
    const found = G.findGrid(doc);
    if (found) return found;
    const raw = G.rawGrid(doc);
    if (!raw) return null;
    const saved = getSync(raw.signature);
    if (!saved) return null;
    return G.applyMapping(raw, saved.mapping, saved.labels);
  }

  const api = { KEY, all, allSync, get, getSync, set, remove, gridFor, hasChrome };
  globalThis.MarkslensMappingStore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
