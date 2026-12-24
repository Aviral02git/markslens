// Tests for the live reader layer. No network: fetch is faked, so what is
// proven here is the plumbing (retry, timeout, budget, provenance, failure to
// exception), not the models' accuracy. Accuracy needs keys and a live run.

import assert from "node:assert/strict";
import { postJson, Budget } from "../src/readers/http.js";
import { readWithGemini } from "../src/readers/gemini.js";
import { readWithOpenRouter } from "../src/readers/openrouter.js";
import { readBoth, readerConfig, readerFailureExceptions, readersAvailable } from "../src/readers/index.js";

let pass = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); pass += 1; console.log("PASS", name); }
  catch (err) { failures.push([name, err]); console.log("FAIL", name, "-", err.message); }
}

const noSleep = async () => {};
const jsonResponse = (body, status = 200, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (k) => headers[k.toLowerCase()] || null },
  text: async () => JSON.stringify(body)
});
const sheetJson = {
  header: { session: "2026-27", subject: "Mathematics", section: "8-B" },
  components: [{ key: "c1", header_text: "FA-I", max_marks: 5 }],
  rows: [{ adm_no: { value: "2241", confidence: 0.98 }, student_name: { value: "Faiz Rao", confidence: 0.9 },
    marks: { c1: { value: 4, confidence: 0.9, raw: "4", dash: false, blank: false, crossed_out: false } } }]
};

await test("a throttled request is retried and then succeeds", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) return jsonResponse({ error: "rate limited" }, 429);
    return jsonResponse({ ok: true });
  };
  const res = await postJson("https://example.invalid/x", { body: {}, fetchImpl, sleep: noSleep });
  assert.equal(res.ok, true);
  assert.equal(res.attempts, 2);
  assert.equal(res.retried, true);
});

await test("Retry-After is honoured when the provider sends it", async () => {
  const waits = [];
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) return jsonResponse({ error: "slow down" }, 429, { "retry-after": "3" });
    return jsonResponse({ ok: true });
  };
  await postJson("https://example.invalid/x", { body: {}, fetchImpl, sleep: async (ms) => waits.push(ms) });
  assert.equal(waits.length, 1);
  assert.equal(waits[0], 3000);
});

await test("a request that never answers is a timeout, not a blank", async () => {
  const fetchImpl = () => new Promise((resolve, reject) => {
    setTimeout(() => {
      const err = new Error("aborted");
      err.name = "AbortError";
      reject(err);
    }, 1);
  });
  const res = await postJson("https://example.invalid/x", { body: {}, fetchImpl, timeoutMs: 5, retries: 1, sleep: noSleep });
  assert.equal(res.ok, false);
  assert.match(res.error, /timed out|aborted/);
});

await test("a 400 is not retried", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return jsonResponse({ error: "bad request" }, 400); };
  const res = await postJson("https://example.invalid/x", { body: {}, fetchImpl, sleep: noSleep });
  assert.equal(res.ok, false);
  assert.equal(calls, 1);
  assert.equal(res.attempts, 1);
});

await test("the request budget stops the run instead of burning the quota", async () => {
  const budget = new Budget(2);
  const fetchImpl = async () => jsonResponse({ error: "rate limited" }, 429);
  const first = await postJson("https://example.invalid/x", { body: {}, fetchImpl, budget, retries: 3, sleep: noSleep });
  assert.equal(first.budget_exhausted, true);
  assert.equal(budget.used, 2);
  assert.equal(budget.left, 0);
});

await test("gemini response is parsed and its own model version recorded", async () => {
  const fetchImpl = async () => jsonResponse({
    modelVersion: "gemini-flash-latest-002",
    candidates: [{ content: { parts: [{ text: JSON.stringify(sheetJson) }] } }],
    usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 400 }
  });
  const run = await readWithGemini({ apiKey: "k", imageBase64: "AAAA", prompt: "p", fetchImpl, sleep: noSleep });
  assert.equal(run.status, "ok");
  assert.equal(run.reader, "A");
  assert.equal(run.model, "gemini-flash-latest-002");
  assert.equal(run.response.rows[0].marks.c1.value, 4);
  assert.equal(run.tokens.input, 1200);
});

await test("openrouter response with a code fence is parsed and resolved model recorded", async () => {
  const fetchImpl = async () => jsonResponse({
    model: "qwen/qwen2.5-vl-72b-instruct",
    choices: [{ message: { content: "```json\n" + JSON.stringify(sheetJson) + "\n```" } }],
    usage: { prompt_tokens: 900, completion_tokens: 300 }
  });
  const run = await readWithOpenRouter({ apiKey: "k", imageBase64: "AAAA", prompt: "p", fetchImpl, sleep: noSleep });
  assert.equal(run.status, "ok");
  assert.equal(run.model, "qwen/qwen2.5-vl-72b-instruct");
  assert.equal(run.response.components.length, 1);
});

await test("a prose answer is a failed read, not an empty sheet", async () => {
  const fetchImpl = async () => jsonResponse({ choices: [{ message: { content: "I cannot read this image." } }] });
  const run = await readWithOpenRouter({ apiKey: "k", imageBase64: "AAAA", prompt: "p", fetchImpl, sleep: noSleep });
  assert.equal(run.status, "failed");
  assert.match(run.error, /not JSON/);
  assert.equal(run.response, undefined);
});

await test("one missing key fails only that reader, and its cells become exceptions", async () => {
  const config = readerConfig({ GEMINI_API_KEY: "k" });
  assert.deepEqual(readersAvailable(config), { a: true, b: false, both: false });
  const fetchImpl = async () => jsonResponse({
    modelVersion: "gemini-flash-latest-002",
    candidates: [{ content: { parts: [{ text: JSON.stringify(sheetJson) }] } }]
  });
  const runs = await readBoth({ imageBase64: "AAAA", config, fetchImpl, sleep: noSleep });
  assert.equal(runs.a.status, "ok");
  assert.equal(runs.b.status, "failed");
  const sheet = { rows: [{ admNo: "2241" }, { admNo: "2243" }], components: [{ key: "c1" }, { key: "c2" }] };
  const exceptions = readerFailureExceptions(sheet, runs);
  assert.equal(exceptions.length, 4);
  assert.equal(exceptions.every((e) => e.reader === "B" && e.reason === "reader_failed"), true);
});

await test("no keys at all means two failed readers and no invented values", async () => {
  const config = readerConfig({});
  const runs = await readBoth({ imageBase64: "AAAA", config, sleep: noSleep });
  assert.equal(runs.a.status, "failed");
  assert.equal(runs.b.status, "failed");
  assert.equal(runs.a.response, undefined);
  assert.equal(runs.budget.used, 0);
});

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
