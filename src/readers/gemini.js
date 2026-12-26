// Reader A: Gemini through Google AI Studio, free tier.
//
// The free tier trains on what you send it, which is why only synthetic sheets
// ever go here. The model name is configuration, not a constant: whatever the
// key can see is set in one place, and the response's own model version is what
// gets recorded in the run.

import { postJson, HTTP_DEFAULTS } from "./http.js";

export const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
export const GEMINI_DEFAULT_MODEL = "gemini-flash-latest";
// A sheet with nine components and a dozen rows is a long answer, and a thinking
// model spends output tokens before it writes any JSON. The default cap truncates
// that answer mid-object, which reads as "response was not JSON" and loses the
// whole sheet, so the cap is raised explicitly instead of left to the default.
export const GEMINI_DEFAULT_MAX_OUTPUT_TOKENS = 65536;
// Gemini 3 counts thinking tokens against the same output cap, and on a wide
// sheet the thinking alone can eat it, which truncates the JSON. Reading a marks
// grid is transcription, not reasoning, so the budget is zero by default and the
// caller can raise it per attempt.
export const GEMINI_DEFAULT_THINKING_BUDGET = 0;

export async function readWithGemini(options) {
  const {
    apiKey, imageBase64, mimeType = "image/png", prompt,
    model = GEMINI_DEFAULT_MODEL, endpoint = GEMINI_ENDPOINT, reader = "A",
    thinkingBudget = GEMINI_DEFAULT_THINKING_BUDGET,
    fetchImpl, budget, sleep, timeoutMs = HTTP_DEFAULTS.timeoutMs, retries = HTTP_DEFAULTS.retries
  } = options || {};

  if (!apiKey) {
    return { reader, provider: "google", model, status: "failed", error: "no API key", attempts: 0 };
  }

  const url = endpoint + "/" + encodeURIComponent(model) + ":generateContent";
  const body = {
    contents: [{
      parts: [
        { text: prompt },
        { inline_data: { mime_type: mimeType, data: imageBase64 } }
      ]
    }],
    generationConfig: {
      response_mime_type: "application/json",
      temperature: 0,
      maxOutputTokens: Number((globalThis.process && globalThis.process.env && globalThis.process.env.GEMINI_MAX_OUTPUT_TOKENS) || GEMINI_DEFAULT_MAX_OUTPUT_TOKENS),
      thinkingConfig: { thinkingBudget: Number(thinkingBudget) }
    }
  };

  const res = await postJson(url, {
    headers: { "x-goog-api-key": apiKey },
    body, fetchImpl, budget, sleep, timeoutMs, retries, label: "gemini:" + model
  });

  if (!res.ok) {
    return { reader, provider: "google", model, status: "failed", error: res.error, status_code: res.status, attempts: res.attempts };
  }

  const candidate = res.json && res.json.candidates && res.json.candidates[0];
  const text = candidate && candidate.content && candidate.content.parts
    ? candidate.content.parts.map((p) => p.text || "").join("")
    : "";
  let parsed = null;
  try { parsed = JSON.parse(text); } catch (err) {
    return {
      reader, provider: "google", model, status: "failed",
      error: "response was not JSON: " + String(text).slice(0, 200), attempts: res.attempts
    };
  }

  const usage = res.json.usageMetadata || {};
  return {
    reader, provider: "google",
    model: res.json.modelVersion || model,
    requested_model: model,
    status: "ok",
    response: parsed,
    attempts: res.attempts,
    tokens: { input: usage.promptTokenCount || null, output: usage.candidatesTokenCount || null }
  };
}
