// Which reader is which, how a run is bounded, and what a failure means.
//
// Two readers, two providers, one contract. A reader that fails does not
// silently produce blanks: every cell it was meant to read becomes an exception
// for the teacher, and the run records the failure with the model name.

import { Budget, HTTP_DEFAULTS } from "./http.js";
import { readWithGemini, GEMINI_DEFAULT_MODEL } from "./gemini.js";
import { readWithOpenRouter, OPENROUTER_DEFAULT_MODEL } from "./openrouter.js";
import { extractionPrompt } from "./prompt.js";

export const READER_DEFAULTS = { requestBudget: 40, timeoutMs: HTTP_DEFAULTS.timeoutMs, retries: HTTP_DEFAULTS.retries };

export function readerConfig(env = (globalThis.process && globalThis.process.env) || {}) {
  return {
    a: {
      provider: "google",
      apiKey: env.GEMINI_API_KEY || env.GOOGLE_AI_STUDIO_KEY || "",
      model: env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL
    },
    b: {
      provider: "openrouter",
      apiKey: env.OPENROUTER_API_KEY || "",
      model: env.OPENROUTER_MODEL || OPENROUTER_DEFAULT_MODEL
    },
    requestBudget: Number(env.READER_REQUEST_BUDGET || READER_DEFAULTS.requestBudget),
    timeoutMs: Number(env.READER_TIMEOUT_MS || READER_DEFAULTS.timeoutMs),
    retries: env.READER_RETRIES === undefined ? READER_DEFAULTS.retries : Number(env.READER_RETRIES)
  };
}

export function readersAvailable(config) {
  return { a: Boolean(config.a.apiKey), b: Boolean(config.b.apiKey), both: Boolean(config.a.apiKey && config.b.apiKey) };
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
  const b = await readWithOpenRouter({
    apiKey: config.b.apiKey, model: config.b.model,
    imageBase64, mimeType, prompt, ...shared
  });

  return {
    a, b,
    provenance: [provenanceOf(a), provenanceOf(b)],
    budget: { max: budget.max, used: budget.used, refused: budget.refused }
  };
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

export { Budget, extractionPrompt, readWithGemini, readWithOpenRouter, GEMINI_DEFAULT_MODEL, OPENROUTER_DEFAULT_MODEL };
