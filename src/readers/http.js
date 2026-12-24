// The one place a reader is allowed to touch the network.
//
// Free tiers throttle, so this owns the three things that keep a run honest:
// a request budget per run, a timeout per request, and retry with backoff. A
// request that never succeeds is reported as a failure, never as a blank value.

export const HTTP_DEFAULTS = {
  timeoutMs: 60000,
  retries: 2,
  backoffMs: 1500,
  maxBackoffMs: 20000
};

export class Budget {
  constructor(max) {
    this.max = max;
    this.used = 0;
    this.refused = 0;
  }
  take() {
    if (this.used >= this.max) { this.refused += 1; return false; }
    this.used += 1;
    return true;
  }
  get left() { return Math.max(0, this.max - this.used); }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function retryAfterMs(headers) {
  try {
    const raw = headers && (headers.get ? headers.get("retry-after") : headers["retry-after"]);
    if (!raw) return null;
    const seconds = Number(raw);
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
    const at = Date.parse(raw);
    if (Number.isFinite(at)) return Math.max(0, at - Date.now());
    return null;
  } catch (err) { return null; }
}

// postJson never throws: every outcome comes back as a value the caller records.
export async function postJson(url, options = {}) {
  const {
    headers = {}, body, timeoutMs = HTTP_DEFAULTS.timeoutMs, retries = HTTP_DEFAULTS.retries,
    backoffMs = HTTP_DEFAULTS.backoffMs, maxBackoffMs = HTTP_DEFAULTS.maxBackoffMs,
    fetchImpl = globalThis.fetch, budget = null, sleep = defaultSleep, label = "request"
  } = options;

  if (typeof fetchImpl !== "function") {
    return { ok: false, status: 0, error: "no fetch available", attempts: 0, retried: false, label };
  }

  let lastError = null;
  let lastStatus = 0;
  let attempts = 0;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (budget && !budget.take()) {
      return {
        ok: false, status: 0, error: "request budget exhausted for this run",
        attempts, retried: attempt > 0, label, budget_exhausted: true
      };
    }
    attempts += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      clearTimeout(timer);
      lastStatus = res.status;
      const text = await res.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch (err) { json = null; }
      if (res.ok && json) {
        return { ok: true, status: res.status, json, attempts, retried: attempts > 1, label };
      }
      lastError = res.ok ? "response was not JSON" : "HTTP " + res.status + (text ? ": " + text.slice(0, 300) : "");
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable) {
        return { ok: false, status: res.status, error: lastError, attempts, retried: attempts > 1, label, body: text.slice(0, 500) };
      }
      const wait = retryAfterMs(res.headers);
      if (attempt < retries) await sleep(Math.min(maxBackoffMs, wait == null ? backoffMs * 2 ** attempt : wait));
    } catch (err) {
      clearTimeout(timer);
      const timedOut = err && (err.name === "AbortError" || /aborted/i.test(String(err.message)));
      lastError = timedOut ? "timed out after " + timeoutMs + " ms" : String(err && err.message || err);
      if (attempt < retries) await sleep(Math.min(maxBackoffMs, backoffMs * 2 ** attempt));
    }
  }
  return { ok: false, status: lastStatus, error: lastError, attempts, retried: attempts > 1, label };
}
