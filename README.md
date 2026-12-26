# README skeleton (repo root)

One photo of the paper marks list becomes the component grids in the school ERP. Two vision models read the sheet, the sheet's own arithmetic and ranges are checked, the rows are reconciled against the roster that is already on the ERP page, every number the readers produced is filled into the grid, the cells that need a person are marked where they sit with the reason, and the extension stops there. Nothing reaches the official record until the teacher presses the ERP's own Save.

It is not OCR that copies a paper sheet. It is a check that stops a wrong mark becoming an official one, including when the paper sheet itself is wrong.

Demo video: [link, under 3 minutes, added before submission].

## What it does

- One sheet, any number of components: the paper list carries every component of one subject and section at once, the ERP opens one component at a time, and one photo plus one confirm fills all of them. Two columns, six or ten, the code reads the count from the sheet.
- Nothing auto-commits: a cell is written only when the two readers agree and the row is reconciled, or when a human decides it.
- The extension never logs in, never presses Save, and never touches totals, Grade or GP.
- It works on any ERP that shows the marks grid as a table, with one mapping step the first time and a file export for the rest. AWES is the only system verified.
- Everything in the repo is synthetic: no real student names, marks or school data.

## Judging criteria to feature

Official criteria were not published as of 24 Dec 2026. Fill this table at kickoff from #project-submissions, before writing code, and delete this sentence.

*Criteria to feature (criterion column to be filled at kickoff)*

| | Feature | Where to see it |
| --- | --- | --- |
| TODO: criterion 1 | One photo to six component grids | demo 0:35 to 2:20 |
| TODO: criterion 2 | Two-model agreement, no auto-pick | docs/02, docs/03 |
| TODO: criterion 3 | Reconciliation against the live roster | docs/03, demo 1:15 |
| TODO: criterion 4 | Human decides every exception | docs/01, docs/03 |
| TODO: criterion 5 | Measured accuracy, not claimed | docs/06 |
| TODO: criterion 6 | Rules and privacy respected | docs/07 |

## How it works

1. Extraction: two vision models read the same photo, each returning the same JSON contract with per-field confidence.
2. Validation: the sheet's own arithmetic, ranges and plausibility are checked, so a sheet that contradicts itself is flagged rather than copied.
3. Roster: the extension reads Admission No, Roll No and Name from the ERP grid that is already open, and the values already in the cells.
4. Reconciliation: rows are matched to the roster by admission number, then name, and only exceptions reach the teacher.
5. Fill: the extension writes the decided marks into the grid, component by component, and stops before Save.

## Works on any ERP, with any column count

Nothing in the grid path is built around one product or one subject. AWES is the first adapter and the only system verified against; everything else goes through the generic path.

- Discovery by header vocabulary: candidate tables are scored by how many known header synonyms they carry, never by column index, page path or DOM class.
- Column count is read from the sheet and from the grid every time. Two component columns, six or ten all work; there is no constant to tune.
- A one-time column mapping step for an ERP whose headers we do not recognise: the teacher clicks the headers to say which is which, it takes seconds, and the mapping is remembered per site and per grid signature.
- Per-ERP adapters are an optimisation, not the mechanism: AWES is the first, and an adapter only shortens a step the generic path already does.
- An ERP with no fillable grid gets the file route: the file is generated in that ERP's own template when one can be seen, otherwise in the generic MarksList shape.

The honest claim, for the demo and for the README: it works on any ERP that shows the marks grid as a table on the page, with one mapping step the first time on a new ERP, and a file export for the rest. AWES is the only system we verified against; the generic path is tested on the replica and on synthetic pages, not on other live school systems.

## Repo layout

```
docs/                  this documentation set
extension/             Manifest V3 extension: grid discovery, mapping store, panel
app/                   confirm screen, one-time column mapping screen, fixtures
src/                   contract, agreement, reconciliation, validation, live and stub readers
replica/               replica ERP grid, labelled demo only
eval/                  synthetic sheets, ground truth, benchmark harness, results
test/                  unit tests, browser harness, fill and panel harnesses
```

## Run it

Nothing here connects to a school system. No install step, no build step, no keys needed for what is built today.

```
python3 eval/generate.py       # regenerate the 13 synthetic sheets and their truth files
node test/run.js               # 19 unit tests
node eval/bench.js             # benchmark over the synthetic set, writes eval/results/bench.json
python3 -m http.server 8099    # then open app/index.html, app/map.html, replica/index.html
```

- Extension: load extension/ unpacked, allow it on the replica's origin.
- Model keys are not in the repo and never will be: they come from the environment (see Readers, keys and the privacy line). The numbers in Benchmark come from live models, not stubs.

## Readers, keys and the privacy line

Two readers decide, a third only settles ties. Reader A is Gemini through Google AI Studio's free tier; reader B is a free vision model through OpenRouter; reader C is Pixtral on Mistral's free tier, optional and asked once per sheet, only when A and B disagreed somewhere. C settles a cell only when its reading matches exactly one of the two with real confidence, and the cell records that it was settled by a third reading and by which model. If C is missing, throttled or unsure, the cell stays an exception. The Anthropic and OpenAI paths stay in the code, unused, so a paid reader can be added without rework if the free set is not accurate enough.

Grok is not in the set, and the reason is factual rather than a judgement: xAI has no free tier for it, Grok needs prepaid credits, and prepaid credits are not purchasable with an Indian payment card. A reader that cannot be funded cannot be part of a free-tier build.

```
GEMINI_API_KEY=...            # reader A, Google AI Studio free tier
OPENROUTER_API_KEY=...        # reader B, free vision model
GEMINI_MODEL=...              # optional, defaults in src/readers/gemini.js
OPENROUTER_MODEL=...          # optional, defaults in src/readers/openrouter.js
MISTRAL_API_KEY=...           # reader C, optional tie-breaker
MISTRAL_MODEL=...             # optional, defaults in src/readers/mistral.js
READER_REQUEST_BUDGET=40      # requests allowed per run
READER_TIMEOUT_MS=60000
READER_RETRIES=2
```

Keys live in the vault, never in this repo. Each cell records which reader produced which value and which model version answered, and the benchmark report names the actual models rather than the ones we asked for.

**Free tiers may train on what they are sent, so only synthetic sheets ever go to them: never a real school sheet, on any tier, free or paid.** That is a rule about the product, not a limitation of the free plan. A school's own deployment points the same code at a paid, non-training endpoint.

Free-tier behaviour is handled in `src/readers/http.js`: a request budget per run, a timeout per request, retry with backoff honouring `Retry-After`. If a reader fails or is throttled, the run records the failure with the model name and every cell that reader owed becomes an exception for the teacher. It never becomes a blank or a guess.

## Benchmark

Numbers are ours, measured on our own synthetic sheets. Method in docs/06.

**Live readers, measured 25 December 2026.** Two real models read 13 of the 13 sheets in `eval/sheets/`, 1013 cells, through the API, and nothing is hand-entered:

- Reader A: `gemini-3.6-flash` through Google AI Studio.
- Reader B: `gemini-3.1-flash-lite` through Google AI Studio.

**Reader B is a second model, not a second vendor, in this run.** It was meant to be a vision model on OpenRouter. That account has no credit left (`total_credits: 0`, `total_usage: 0.0505`), a paid model returns HTTP 402 on the request, and the free vision models either returned 429 or did not answer within 90 seconds on 25 December 2026. The OpenRouter path is unchanged in `src/readers/openrouter.js` and is what a funded key uses. Two-vendor diversity is therefore **not** measured here, and no number below should be read as if it were.

**All 13 sheets ran.** Getting there took three passes, and the last two sheets needed a retry. `gemini-3-flash-preview` hit its daily cap after about 27 requests (HTTP 429, a 15-hour retry delay), the vault's second key is on a project with no credit and returns 402, and the project turned out to be on the free tier, capped at 20 requests per day per model, while a 13-sheet two-model run needs 26. The set was re-read on `gemini-3.6-flash`, which had quota left. Sheets 10 and 13 then came back roughly one attempt in two with JSON that did not parse, so the harness retries that sheet with a different thinking budget, up to three attempts, and each attempt replaces the previous one whole so a retry cannot double-count a cell. That is what closed the set.

The stub row is kept because it is a different measurement, not an older version of the same one: the stubs perturb the generated truth, so they measure the pipeline with a known error rate, while the live row measures what two models actually returned.

| Measure | Live readers, 25 December 2026 | Stub readers, 24 Dec 2026 |
| --- | --- | --- |
| Cells in the set | 1013 | 1013 |
| Reader A field exact match | 1.000 | 0.868 |
| Reader B field exact match | 1.000 | 0.869 |
| Agreement rate | 0.788 | 0.880 |
| Disagreement rate | 0.000 | 0.015 |
| Common-mode errors (both agree, both wrong) | 0 | 19 |
| Wrong values that would have been committed | 0 | 19 |
| Catch rate (wrong cells stopped) | 0.000 (no wrong cell existed to catch) | 0.441 |
| Name match precision | 1.000 | 1 |
| False auto-match rate (same first name) | 0.000 | 0 |
| Arithmetic catch rate | 1.000 | 1 |
| False arithmetic flags | 0 | 0 |
| Copy-error detection | 1.000 | 1 |
| Rows still wrong after the arithmetic gate | 0 of 0 gated rows | 2 of 17 gated rows |

Reader A and B field exact match are what the models did. Name match precision, false auto-match, arithmetic catch rate, false arithmetic flags, copy-error detection and the arithmetic gate are properties of the reconciliation and validation layers over the same sheets, so they are the same in both columns; the live row is the one that matters for the extraction numbers.

The gap between the agreement rate and 100% is not disagreement: the two readers contradicted each other on 0.0% of cells, and the rest of the gap is cells the readers themselves were unsure about (10.7% of cells fell below the confidence floor), plus dashes and blanks. Every one of those reaches the teacher rather than being auto-filled.

The two numbers that matter most are the ones a normal OCR demo does not report: 0 cells where both readers agreed and both were wrong, and 0 rows still wrong after the arithmetic gate. That is why the confirm screen, not the readers, is the product.

Cost and time, measured on this run: 105.7 seconds per sheet for both readers together, 102875 tokens from reader A and 84661 from reader B. At the Google AI Studio list price checked on 25 December 2026 that is about $0.3315 for reader A and $0.1044 for reader B, so about $0.0335 per sheet and $0.4359 for the set. The OpenRouter side cost $0.00 because it could not run. Tokens are measured; the money figure is computed from those tokens and the list price, and it is labelled that way.

Source: `eval/results/bench-live.json`, reproducible with `node eval/bench-live.js` and two keys in the environment. `eval/results/bench.json` holds the stub run.

## What existed before the build window

All product code in this repo was written on 24 December 2026, three days before the 27 December kickoff. This section is the disclosure of that, and it is not edited afterwards.

- Synthetic sheet generator, 13 sheets with ground truth, including 2-component, 6-component and 9-component sheets, an out-of-100 sheet, a same-first-name pair, a wrong-total sheet, a flat-column sheet, and pencil, tilt and blur variants: `eval/generate.py`, `eval/sheets/`, `eval/truth/`.
- Replica ERP grid: `replica/`. Labelled "demo only, not the school system" on screen.
- Contract, agreement, reconciliation, validation, live readers and stub readers: `src/`.
- Extension grid discovery, one-time mapping store, panel with mapping and MarksList export: `extension/`.
- Confirm screen and mapping screen: `app/`.
- Benchmark harness and results, stub and live: `eval/bench.js`, `eval/bench-live.js`, `eval/results/`.
- This documentation set: `docs/`.

Nothing in the repo came from a school, a vendor, a public dataset or a previous project. There are no real student names, marks or school data anywhere in it. The real sheet photos used to check the layout were never copied into the repo, the demo, the benchmark set or the machine that built this.

## Disclosure

```
Submitted to the Dumroo Hackathon, 27-28 Dec 2026.
Product code in this repo was written on 24 Dec 2026, before the window, and is disclosed as such here and in BUILD-LOG.md, which is dated line by line.
This documentation set was also written before the window and is disclosed as such.
AI use: two vision models read each sheet; a human decides every disagreement and every exception; code written with an assistant.
The ERP grid in the demo is a replica we built, labelled on screen. No login to any school system.
All sheets, rosters and names are synthetic. No real student data appears anywhere.
Benchmark numbers are ours, measured on our own synthetic sheets, not vendor benchmarks.
```
