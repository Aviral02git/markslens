# Deployment and repo layout

Everything runs from three places: a Vercel deployment for the app and the proxy, a static replica page, and an unpacked extension in the teacher's browser.

## Repo layout

```
README.md
docs/
  00-architecture.md
  01-data-model.md
  02-extraction-contract.md
  03-reconciliation.md
  04-extension.md
  05-sheet-and-grid.md
  06-benchmark.md
  07-privacy-and-rules.md
  08-deployment-and-repo-layout.md
  09-any-erp.md
  10-validation.md
app/            Next.js confirm screen
proxy/          api/read.ts, the only place keys exist
extension/      manifest.json, content.js, panel.js
replica/        index.html, replica.css, replica.js
eval/
  sheets/       generated images
  truth/        ground truth JSON
  results/      raw model output and scored results
  pages/        synthetic ERP-like pages for grid discovery tests
  generate.py   sheet generator
```

## The proxy

- One route, POST /api/read, body {imageBase64, prompt, model}. It returns the model's JSON and the usage numbers.
- Keys: ANTHROPIC_API_KEY, GOOGLE_AI_API_KEY, OPENAI_API_KEY as Vercel environment variables, never in the repo.
- Limits: a maximum image size, a per-IP request budget, and a hard timeout per call.
- It logs nothing but a request id, the model name, latency and token counts. No image, no rows, no roster.
- It rejects any request whose origin is not the app's own origin.

## Request shape

```
POST /api/read
{"model": "reader-a", "imageBase64": "<jpeg>", "prompt": "<the extraction contract>"}

200 {"ok": true, "json": { ...contract... }, "usage": {"in": 1980, "out": 1440, "ms": 3120}}
4xx/5xx {"ok": false, "error": "timeout" | "upstream" | "bad_image" | "bad_json"}
```

## Local development

1. npm install, then npm run dev for the app.
2. vercel dev for the proxy route, with the keys in .env.local, which is gitignored.
3. Open replica/index.html through a local server so the extension can match the origin.
4. Load the extension unpacked from extension/ and allow it on the replica's origin.
5. Run eval/generate.py to rebuild the sheets and the truth, then the scoring script.

## Demo checklist

1. Replica open, filters set to the same session, section and subject as the sheet.
2. Sheet photo ready, and the component switcher on component one.
3. Confirm screen loaded, both readers warm, one known disagreement prepared and one dash prepared.
4. Extension loaded and highlights verified once before recording.
5. Timer visible, three minutes, and the disclosure lines said out loud.

## Freeze and submit

1. Code freeze two hours before the deadline.
2. README finished: criteria table, benchmark numbers with n, disclosure, pre-window note.
3. Video under three minutes, uploaded, link in the README's first screen.
4. Repo public if the rules allow it, and the submission form filled from the README, not from memory.
5. Deadline: Monday 28 Dec, 7 PM IST. Submit with time to spare; the form is the only thing that counts.

> **Unverified.** Deliverables, submission format and judging criteria were not published on 24 Dec 2026. #project-submissions says the form, deadline and deliverables will be posted by organizers, so this checklist is re-read at kickoff.

## Live demo

The confirm screen is deployed as a static site on Cloudflare Workers, from `deploy/`:

```bash
./deploy/build-public.sh
cd deploy && npx wrangler deploy
```

https://markslens.04aviral-mishra.workers.dev serves the app, the replica grid, the
synthetic sheets and their ground truth. It is the stub-reader build: the header
pill says "stub readers, no model keys" and no key is in the page. The flow on that
page is the real one, driven end to end in a browser: run both readers, decide the
exceptions, fill the open grid, read the cells back, export the MarksList.
