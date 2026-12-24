// Reader C: Pixtral through Mistral's free tier, optional.
//
// It is not a third opinion on every cell. It is asked once per sheet, and only
// when A and B disagreed somewhere, so a tie can be settled without asking the
// teacher. If it is throttled, missing or unsure, the cell stays an exception.

import { postJson, HTTP_DEFAULTS } from "./http.js";

export const MISTRAL_ENDPOINT = "https://api.mistral.ai/v1/chat/completions";
export const MISTRAL_DEFAULT_MODEL = "pixtral-12b-2409";

export async function readWithMistral(options) {
  const {
    apiKey, imageBase64, mimeType = "image/png", prompt,
    model = MISTRAL_DEFAULT_MODEL, endpoint = MISTRAL_ENDPOINT,
    fetchImpl, budget, sleep, timeoutMs = HTTP_DEFAULTS.timeoutMs, retries = HTTP_DEFAULTS.retries
  } = options || {};

  if (!apiKey) {
    return { reader: "C", provider: "mistral", model, status: "failed", error: "no API key", attempts: 0 };
  }

  const body = {
    model,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [{
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: "data:" + mimeType + ";base64," + imageBase64 }
      ]
    }]
  };

  const res = await postJson(endpoint, {
    headers: { authorization: "Bearer " + apiKey },
    body, fetchImpl, budget, sleep, timeoutMs, retries, label: "mistral:" + model
  });

  if (!res.ok) {
    return { reader: "C", provider: "mistral", model, status: "failed", error: res.error, status_code: res.status, attempts: res.attempts };
  }

  const choice = res.json && res.json.choices && res.json.choices[0];
  const text = choice && choice.message ? String(choice.message.content || "") : "";
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let parsed = null;
  try { parsed = JSON.parse(cleaned); } catch (err) {
    return {
      reader: "C", provider: "mistral", model, status: "failed",
      error: "response was not JSON: " + text.slice(0, 200), attempts: res.attempts
    };
  }

  const usage = res.json.usage || {};
  return {
    reader: "C", provider: "mistral",
    model: res.json.model || model,
    requested_model: model,
    status: "ok",
    response: parsed,
    attempts: res.attempts,
    tokens: { input: usage.prompt_tokens || null, output: usage.completion_tokens || null }
  };
}
