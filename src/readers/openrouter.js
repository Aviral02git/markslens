// Reader B: a free vision model through OpenRouter.
//
// Same contract, different provider on purpose: two vendors fail differently.
// The model that actually answered is taken from the response, because OpenRouter
// routes and reports the resolved model itself.

import { postJson, HTTP_DEFAULTS } from "./http.js";

export const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
export const OPENROUTER_DEFAULT_MODEL = "qwen/qwen2.5-vl-72b-instruct:free";

export async function readWithOpenRouter(options) {
  const {
    apiKey, imageBase64, mimeType = "image/png", prompt,
    model = OPENROUTER_DEFAULT_MODEL, endpoint = OPENROUTER_ENDPOINT,
    fetchImpl, budget, sleep, timeoutMs = HTTP_DEFAULTS.timeoutMs, retries = HTTP_DEFAULTS.retries,
    referer = "https://github.com/Aviral02git/markslens", title = "MarksLens",
    maxTokens = Number((globalThis.process && globalThis.process.env && globalThis.process.env.OPENROUTER_MAX_TOKENS) || 0)
  } = options || {};

  if (!apiKey) {
    return { reader: "B", provider: "openrouter", model, status: "failed", error: "no API key", attempts: 0 };
  }

  const body = {
    model,
    temperature: 0,
    ...(maxTokens > 0 ? { max_tokens: maxTokens } : {}),
    response_format: { type: "json_object" },
    messages: [{
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: "data:" + mimeType + ";base64," + imageBase64 } }
      ]
    }]
  };

  const res = await postJson(endpoint, {
    headers: { authorization: "Bearer " + apiKey, "HTTP-Referer": referer, "X-Title": title },
    body, fetchImpl, budget, sleep, timeoutMs, retries, label: "openrouter:" + model
  });

  if (!res.ok) {
    return { reader: "B", provider: "openrouter", model, status: "failed", error: res.error, status_code: res.status, attempts: res.attempts };
  }

  const choice = res.json && res.json.choices && res.json.choices[0];
  const text = choice && choice.message ? String(choice.message.content || "") : "";
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let parsed = null;
  try { parsed = JSON.parse(cleaned); } catch (err) {
    return {
      reader: "B", provider: "openrouter", model, status: "failed",
      error: "response was not JSON: " + text.slice(0, 200), attempts: res.attempts
    };
  }

  const usage = res.json.usage || {};
  return {
    reader: "B", provider: "openrouter",
    model: res.json.model || model,
    requested_model: model,
    status: "ok",
    response: parsed,
    attempts: res.attempts,
    tokens: { input: usage.prompt_tokens || null, output: usage.completion_tokens || null }
  };
}
