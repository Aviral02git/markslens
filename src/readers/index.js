// Which reader is which, how a run is bounded, and what a failure means.
//
// Two readers, two providers, one contract. A reader that fails does not
// silently produce blanks: every cell it was meant to read becomes an exception
// for the teacher, and the run records the failure with the model name.

import { Budget, HTTP_DEFAULTS } from "./http.js";
import { readWithGemini, GEMINI_DEFAULT_MODEL } from "./gemini.js";
import { readWithOpenRouter, OPENROUTER_DEFAULT_MODEL } from "./openrouter.js";
import { readWithMistral, MISTRAL_DEFAULT_MODEL } from "./mistral.js";
import { extractionPrompt } from "./prompt.js";
import { compareCell, MIN_CONFIDENCE } from "../agree.js";

export const READER_DEFAULTS = { requestBudget: 40, timeoutMs: HTTP_DEFAULTS.timeoutMs, retries: HTTP_DEFAULTS.retries };

export function readerConfig(env = (globalThis.process && globalThis.process.env) || {}) {
  return {
    a: {
      provider: "google",
      apiKey: env.GEMINI_API_KEY || env.GOOGLE_AI_STUDIO_KEY || "",
      model: env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL
    },
    b: env.READER_B_PROVIDER === "google"
      ? {
          provider: "google",
          apiKey: env.GEMINI_B_API_KEY || env.GEMINI_API_KEY || "",
          model: env.GEMINI_B_MODEL || "gemini-3.1-flash-lite-preview"
        }
      : {
          provider: "openrouter",
          apiKey: env.OPENROUTER_API_KEY || "",
          model: env.OPENROUTER_MODEL || OPENROUTER_DEFAULT_MODEL
        },
    c: {
      provider: "mistral",
      apiKey: env.MISTRAL_API_KEY || "",
      model: env.MISTRAL_MODEL || MISTRAL_DEFAULT_MODEL
    },
    requestBudget: Number(env.READER_REQUEST_BUDGET || READER_DEFAULTS.requestBudget),
    timeoutMs: Number(env.READER_TIMEOUT_MS || READER_DEFAULTS.timeoutMs),
    retries: env.READER_RETRIES === undefined ? READER_DEFAULTS.retries : Number(env.READER_RETRIES)
  };
}

export function readersAvailable(config) {
  return {
    a: Boolean(config.a.apiKey),
    b: Boolean(config.b.apiKey),
    c: Boolean(config.c && config.c.apiKey),
    both: Boolean(config.a.apiKey && config.b.apiKey)
  };
}

function provenanceOf(run) {
  return {
    reader: run.reader,
    provider: run.provider,
    model: run.model,
    requested_model: run.requested_model || run.model,
    status: run.status,
    attempts: run.attempts || 0,
    error: run.error || null,
    tokens: run.tokens || null
  };
}

// One sheet through both readers, sharing one request budget so a run cannot
// burn a free tier's daily quota halfway through the set.
export async function readBoth(options) {
  const {
    imageBase64, mimeType = "image/png", prompt = extractionPrompt(), config,
    fetchImpl, sleep, budget = new Budget(config.requestBudget)
  } = options || {};

  const shared = { fetchImpl, sleep, budget, timeoutMs: config.timeoutMs, retries: config.retries };

  const a = await readWithGemini({
    apiKey: config.a.apiKey, model: config.a.model,
    imageBase64, mimeType, prompt, ...shared
  });
  const b = config.b.provider === "google"
    ? await readWithGemini({
        apiKey: config.b.apiKey, model: config.b.model, reader: "B",
        imageBase64, mimeType, prompt, ...shared
      })
    : await readWithOpenRouter({
        apiKey: config.b.apiKey, model: config.b.model,
        imageBase64, mimeType, prompt, ...shared
      });

  return {
    a, b,
    provenance: [provenanceOf(a), provenanceOf(b)],
    budget: { max: budget.max, used: budget.used, refused: budget.refused }
  };
}

// Line the two readings up by admission number and component key.
export function joinSheets(responseA, responseB) {
  const rowsA = new Map(responseA.rows.map((r) => [String((r.adm_no || {}).value || ""), r]));
  const rowsB = new Map(responseB.rows.map((r) => [String((r.adm_no || {}).value || ""), r]));
  const keys = responseA.components.map((c) => c.key);
  const maxes = new Map(responseA.components.map((c) => [c.key, typeof c.max_marks === "number" ? c.max_marks : 5]));
  const out = [];
  for (const [admNo, rowA] of rowsA) {
    const rowB = rowsB.get(admNo);
    for (const key of keys) {
      const cellA = rowA.marks ? rowA.marks[key] : null;
      const cellB = rowB && rowB.marks ? rowB.marks[key] : null;
      const verdict = cellA && cellB ? compareCell(cellA, cellB, maxes.get(key)) : { status: "missing" };
      out.push({
        admNo, component: key, verdict,
        a: cellA ? cellA.value : null, b: cellB ? cellB.value : null,
        max: maxes.get(key)
      });
    }
  }
  return out;
}

// A third reading settles a disagreement only when it matches exactly one of the
// two, and only with real confidence. Anything else stays an exception: the
// rule that a wrong mark never gets picked by a majority vote holds.
export function tieBreak(disagreed, runC) {
  const resolved = [];
  const unresolved = [];
  const rowsC = runC && runC.status === "ok"
    ? new Map(runC.response.rows.map((r) => [String((r.adm_no || {}).value || ""), r]))
    : null;
  for (const cell of disagreed) {
    const row = rowsC ? rowsC.get(cell.admNo) : null;
    const cellC = row && row.marks ? row.marks[cell.component] : null;
    const valueC = cellC && cellC.value !== null && cellC.value !== undefined ? Number(cellC.value) : null;
    const confidence = cellC && typeof cellC.confidence === "number" ? cellC.confidence : 0;
    const matchesA = valueC !== null && valueC === cell.a;
    const matchesB = valueC !== null && valueC === cell.b;
    if (valueC !== null && confidence >= MIN_CONFIDENCE && matchesA !== matchesB) {
      resolved.push({
        ...cell, value: valueC, source: "third_reader", model: runC.model,
        confidence, agrees_with: matchesA ? "A" : "B"
      });
    } else {
      unresolved.push({
        ...cell, third: valueC, third_confidence: confidence,
        third_status: runC ? runC.status : "not_requested"
      });
    }
  }
  return { resolved, unresolved, asked: Boolean(runC), model: runC ? runC.model : null };
}

// Every cell a failed reader was responsible for becomes an exception the
// teacher sees. Never a blank, never a zero, never a guess.
export function readerFailureExceptions(sheet, runs) {
  const out = [];
  const failed = [runs.a, runs.b].filter((r) => r && r.status !== "ok");
  for (const run of failed) {
    for (const row of sheet.rows) {
      for (const comp of sheet.components) {
        out.push({
          admNo: String(row.admNo),
          componentKey: comp.key,
          reason: "reader_failed",
          reader: run.reader,
          detail: (run.provider || "") + " " + (run.model || "") + ": " + (run.error || "failed")
        });
      }
    }
  }
  return out;
}

// One sheet end to end: A and B always, C only when they disagreed somewhere.
export async function readSheetWithTieBreak(options) {
  const { imageBase64, mimeType = "image/png", prompt = extractionPrompt(), config,
    fetchImpl, sleep, budget = new Budget(config.requestBudget) } = options || {};

  const runs = await readBoth({ imageBase64, mimeType, prompt, config, fetchImpl, sleep, budget });
  const pairs = runs.a.status === "ok" && runs.b.status === "ok" ? joinSheets(runs.a.response, runs.b.response) : [];
  const disagreed = pairs.filter((p) => p.verdict.status === "disagree");

  let c = null;
  if (disagreed.length && config.c && config.c.apiKey) {
    c = await readWithMistral({
      apiKey: config.c.apiKey, model: config.c.model,
      imageBase64, mimeType, prompt, fetchImpl, sleep, budget,
      timeoutMs: config.timeoutMs, retries: config.retries
    });
  }

  return {
    ...runs,
    c,
    provenance: [...runs.provenance, ...(c ? [provenanceOf(c)] : [])],
    pairs,
    disagreed: disagreed.length,
    tieBreak: tieBreak(disagreed, c)
  };
}

export { Budget, extractionPrompt, readWithGemini, readWithOpenRouter, readWithMistral,
  GEMINI_DEFAULT_MODEL, OPENROUTER_DEFAULT_MODEL, MISTRAL_DEFAULT_MODEL };
