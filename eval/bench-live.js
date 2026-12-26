// Live benchmark: the same synthetic set, through the two real readers.
//
// This script has never made a live call. It refuses to run without both keys,
// and when the keys arrive it writes eval/results/bench-live.json with the model
// that actually answered each sheet, per-cell provenance, and every failure.
//
// A reader that fails mid-run does not quietly lower the score: its cells are
// recorded as exceptions, which is what the teacher would see.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compareCell } from "../src/agree.js";
import { validateResponse } from "../src/contract.js";
import { readSheetWithParseRetry, readerConfig, readersAvailable, readerFailureExceptions, Budget } from "../src/readers/index.js";
import { sheetMetrics, totalsFrom } from "./live-metrics.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHEETS = path.join(ROOT, "eval", "sheets");
const TRUTH = path.join(ROOT, "eval", "truth");
const OUT = path.join(ROOT, "eval", "results", (globalThis.process && globalThis.process.env && globalThis.process.env.BENCH_OUT) || "bench-live.json");

const config = readerConfig();
const available = readersAvailable(config);
if (!available.both) {
  console.error("Both reader keys are needed for a live run.");
  console.error("  reader A: GEMINI_API_KEY (Google AI Studio, free tier)");
  console.error("  reader B: OPENROUTER_API_KEY (free vision model)");
  console.error("  reader C: MISTRAL_API_KEY (optional, Pixtral tie-breaker)");
  console.error("Nothing was called. The stub benchmark is still the only measured set.");
  process.exit(2);
}

const budget = new Budget(config.requestBudget);
const runStartedAt = Date.now();
const ONLY = String((globalThis.process && globalThis.process.env && globalThis.process.env.BENCH_ONLY) || "")
  .split(",").map((x) => x.trim()).filter(Boolean);
const sheets = fs.readdirSync(SHEETS).filter((f) => /\.png$/i.test(f))
  .filter((f) => !ONLY.length || ONLY.includes(path.basename(f, ".png"))).sort();
// Sheets are independent, so a set can be read a few at a time. 1 is the
// default: one sheet at a time, in order, the way the set was first read.

// The prompt asks both readers for positional keys, c1..cN, because that is the
// only key a model can invent reliably from a photo. Mapping those onto the
// subject's component names is the same one-time column mapping the extension
// does on a real ERP, so the harness does it by position, left to right.
function mapByPosition(response, truth) {
  if (!response || !Array.isArray(response.components)) return response;
  const renamed = new Map();
  response.components.forEach((c, i) => {
    const target = truth.components[i];
    if (target) renamed.set(c.key, target.key);
  });
  const components = response.components
    .map((c, i) => (truth.components[i] ? { ...c, key: truth.components[i].key, header_text: c.header_text || truth.components[i].label } : c))
    .filter((c, i) => Boolean(truth.components[i]));
  const rows = (response.rows || []).map((r) => {
    const marks = {};
    for (const [k, v] of Object.entries(r.marks || {})) marks[renamed.get(k) || k] = v;
    return { ...r, marks };
  });
  return { ...response, components, rows };
}

const CONCURRENCY = Math.max(1, Number((globalThis.process && globalThis.process.env && globalThis.process.env.BENCH_CONCURRENCY) || 1));
const perSheet = [];

async function runSheet(file) {
  const id = path.basename(file, ".png");
  const truth = JSON.parse(fs.readFileSync(path.join(TRUTH, id + ".json"), "utf8"));
  const imageBase64 = fs.readFileSync(path.join(SHEETS, file)).toString("base64");
  const sheetStartedAt = Date.now();
  const runs = await readSheetWithParseRetry({ imageBase64, mimeType: "image/png", config, budget });
  for (const reader of ["a", "b"]) {
    if (runs[reader] && runs[reader].status === "ok") {
      runs[reader].response = mapByPosition(runs[reader].response, truth);
    }
  }

  const entry = {
    sheet: id,
    seconds: Number(((Date.now() - sheetStartedAt) / 1000).toFixed(1)),
    statuses: { a: runs.a.status, b: runs.b.status, c: runs.c ? runs.c.status : "not asked" },
    parse_attempts: runs.parse_attempts,
    provenance: runs.provenance,
    budget: runs.budget,
    validation: {},
    cells: [],
    exceptions: readerFailureExceptions(truth, runs),
    tieBreak: {
      asked: runs.tieBreak.asked,
      model: runs.tieBreak.model,
      resolved: runs.tieBreak.resolved.map((r) => ({ admNo: r.admNo, component: r.component, value: r.value, agrees_with: r.agrees_with })),
      unresolved: runs.tieBreak.unresolved.map((u) => ({ admNo: u.admNo, component: u.component, third: u.third, third_status: u.third_status }))
    }
  };

  for (const reader of ["a", "b"]) {
    const run = runs[reader];
    if (run.status !== "ok") { entry.validation[reader] = { ok: false, errors: [run.error] }; continue; }
    const check = validateResponse(run.response, truth.components.map((c) => c.key));
    entry.validation[reader] = { ok: check.ok, errors: check.errors, warnings: check.warnings };
  }

  if (runs.a.status === "ok" && runs.b.status === "ok") {
    const rowsA = new Map(runs.a.response.rows.map((r) => [String((r.adm_no || {}).value || ""), r]));
    const rowsB = new Map(runs.b.response.rows.map((r) => [String((r.adm_no || {}).value || ""), r]));
    for (const row of truth.rows) {
      const key = String(row.admNo);
      const a = rowsA.get(key);
      const b = rowsB.get(key);
      for (const comp of truth.components) {
        const cellA = a && a.marks ? a.marks[comp.key] : null;
        const cellB = b && b.marks ? b.marks[comp.key] : null;
        const verdict = cellA && cellB ? compareCell(cellA, cellB, comp.max) : { status: "missing" };
        const truthValue = row.marks[comp.key];
        entry.cells.push({
          admNo: key, component: comp.key, truth: truthValue,
          a: cellA ? cellA.value : null, b: cellB ? cellB.value : null,
          status: verdict.status, agreed_value: verdict.value == null ? null : verdict.value,
          a_correct: cellA ? cellA.value === truthValue : false,
          b_correct: cellB ? cellB.value === truthValue : false,
          provenance: { a: runs.a.model, b: runs.b.model }
        });
      }
    }
  }

  entry.downstream = sheetMetrics(truth, runs, entry.cells);
  return entry;
}

const emptyEntry = (file, err) => ({
  sheet: path.basename(file, ".png"),
  statuses: { a: "error", b: "error", c: "not asked" },
  provenance: [], budget: {}, validation: {}, cells: [], exceptions: [],
  error: String(err),
  tieBreak: { asked: false, model: null, resolved: [], unresolved: [] }
});

for (let i = 0; i < sheets.length; i += CONCURRENCY) {
  const batch = sheets.slice(i, i + CONCURRENCY);
  const done = await Promise.all(batch.map((f) => runSheet(f).catch((err) => emptyEntry(f, err))));
  for (const entry of done) {
    perSheet.push(entry);
    console.log(entry.sheet, "a:", entry.statuses.a, "b:", entry.statuses.b, "c:", entry.statuses.c,
      "cells:", entry.cells.length, "exceptions:", entry.exceptions.length,
      "settled by third reader:", entry.tieBreak.resolved.length);
  }
  if (budget.left === 0) { console.error("Request budget exhausted; stopping before the set is complete."); break; }
}

const cells = perSheet.flatMap((s) => s.cells);
const pct = (n, d) => (d ? Number((n / d).toFixed(3)) : 0);
const summary = {
  measured_at: new Date().toISOString(),
  live: true,
  models: perSheet.flatMap((s) => s.provenance).reduce((acc, p) => {
    const key = p.reader + ":" + p.model;
    acc[key] = acc[key] || { reader: p.reader, provider: p.provider, model: p.model, sheets: 0, failures: 0 };
    acc[key].sheets += 1;
    if (p.status !== "ok") acc[key].failures += 1;
    return acc;
  }, {}),
  sheets: perSheet.length,
  cells: cells.length,
  a_exact: pct(cells.filter((c) => c.a_correct).length, cells.length),
  b_exact: pct(cells.filter((c) => c.b_correct).length, cells.length),
  agreement_rate: pct(cells.filter((c) => c.status === "agreed").length, cells.length),
  disagreement_rate: pct(cells.filter((c) => c.status === "disagree").length, cells.length),
  common_mode_errors: cells.filter((c) => c.status === "agreed" && !c.a_correct).length,
  reader_failure_exceptions: perSheet.reduce((n, s) => n + s.exceptions.length, 0),
  tie_break_asked_on_sheets: perSheet.filter((s) => s.tieBreak.asked).length,
  tie_break_resolved_cells: perSheet.reduce((n, s) => n + s.tieBreak.resolved.length, 0),
  tie_break_still_exceptions: perSheet.reduce((n, s) => n + s.tieBreak.unresolved.length, 0),
  budget_used: budget.used,
  downstream: totalsFrom(perSheet),
  seconds_total: Number(((Date.now() - runStartedAt) / 1000).toFixed(1)),
  seconds_per_sheet: Number(((Date.now() - runStartedAt) / 1000 / Math.max(1, perSheet.length)).toFixed(1)),
  reader_models: Object.fromEntries(Object.entries(perSheet.flatMap((s) => s.provenance).reduce((acc, p) => {
    const key = p.reader;
    acc[key] = acc[key] || { provider: p.provider, model: p.model, tokens: 0, failures: 0, sheets: 0 };
    acc[key].sheets += 1;
    if (p.status !== "ok") acc[key].failures += 1;
    if (p.tokens && typeof p.tokens.total === "number") acc[key].tokens += p.tokens.total;
    else if (p.tokens && typeof p.tokens.total_tokens === "number") acc[key].tokens += p.tokens.total_tokens;
    return acc;
  }, {})))
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ summary, perSheet }, null, 2));
console.log("\nWrote", path.relative(ROOT, OUT));
console.log(JSON.stringify(summary, null, 2));
