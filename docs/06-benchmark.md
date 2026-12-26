# Benchmark methodology

Every number in the README comes from this method, on our own synthetic sheets. No vendor benchmark is quoted, and no number is reported without the n behind it.

## The synthetic set

*13 sheets in the committed set, generated to the real layout*

`eval/generate.py` writes each sheet and its ground truth from a seed, so the set is exactly reproducible. This is what the committed set contains today:

| Case | Sheets | Which sheets | What it tests |
| --- | --- | --- | --- |
| Six-component sheet, pen | 6 | 01, 03, 04, 08, 11, 13 | Baseline |
| Six-component sheet, faint pencil | 3 | 02, 07, 12 | Low contrast, 1/7, 4/9, 5/6 confusion |
| Tilt and blur | 6 | 02, 03, 08, 10, 12, 07 | A photo taken slightly crooked or soft |
| Two-component sheet | 2 | 05, 09 | A subject with two columns, to prove no count is baked in |
| Nine-component sheet | 2 | 06, 10 | A wider subject, more columns than the ERP grid shows at once |
| Marks out of 100 | 1 | 07 | Two-digit marks, to break any single-digit assumption |
| Same first name | 2 | 04, 11 | Two students named Ritika, one written as Ritika S. |
| Leaver on the sheet | 1 | 04 | An admission number the roster does not hold |
| Wrong printed total | 2 | 03 (2 rows), 12 (1 row) | The sheet's own Total FA disagrees with its components |
| Copy error | 1 | 13 | The same value repeated down a whole column |

The generator is written so the set can be widened (clean printed sheets, Hinglish name variants, already-filled grids, duplicate rows), and those cases are not in the committed set yet. A number in this document never describes a case the set does not contain: the counts above are read off `eval/truth/` and `eval/generate.py`.

Each sheet is generated to the paper layout: header block with session, subject, section and teacher, then serial, ADM. NO., NAME OF STUDENTS, six components out of 5, Total FA, Written Test, Total. Names are generated. No real student data is used anywhere, including the images in the repo.

## Ground truth

```
// eval/truth/sheet-07.json
{
  "sheetId": "sheet-07",
  "header": {"session": "2026-27", "subject": "Mathematics", "section": "8-B", "teacher": "R. K."},
  "components": ["conceptual_understanding", "spatial_relationships", "unit_conversion",
                 "procedural_ability", "problem_solving", "mathematical_sensibility"],
  "rows": [
    {"admNo": "2214", "name": "Ritika S.", "marks": {"conceptual_understanding": 4, "spatial_relationships": 3,
      "unit_conversion": 5, "procedural_ability": 4, "problem_solving": 4, "mathematical_sensibility": 5},
     "absent": [], "crossedOut": {"procedural_ability": 2}}
  ]
}
```

- Truth is written by the generator, so it is exact and it is not a human reading of the image.
- Eight sheets are also hand-checked against the generator's truth and named in the README, which catches a generator bug rather than a model error.
- A dash in the truth is an entry in absent, never a 0.

## Extraction metrics

- field_exact: the share of component cells whose value equals truth exactly, per model and for the agreeing pair.
- sheet_all_correct: the share of sheets where every component cell is exactly right.
- agreement_rate and disagreement_rate: how often the two readers return the same value for a cell.
- common_mode_errors: cells where both readers agree and both are wrong. This is the number that matters, because nothing flags it.
- catch_rate: of the cells that were wrong somewhere in the pair, the share that reached the teacher.
- wrong_committed: cells written into the grid with a wrong value. Report 0 only if it is 0 at the chosen threshold, otherwise raise the threshold and report the review load there.
- sec_per_sheet and cost_per_sheet: measured, from timestamps and the returned usage numbers.

## Reconciliation metrics

- match_precision and match_recall against the synthetic roster.
- unmatched_sheet_side_rate and unmatched_roster_side_rate.
- ambiguous_rate and duplicate_rate.
- dash_and_blank_rate, and whether every dash became an absent rather than a 0.
- taps_to_clear_per_sheet: taps needed to clear a messy sheet's exceptions. Target under 1 on clean sheets.
- false_auto_match_rate: a matched row that points at the wrong student. Must be 0.

## The baseline

1. Take 30 students and 6 components, and enter them by hand from the same sheet into the replica grid.
2. Time it once, honestly, including the totals the ERP computes and the checks a teacher actually does.
3. Report the minutes, and report the error count found in a second pass over the hand-typed grid.
4. Use the same 30 students and the same sheet for the tool's run, so the comparison is like for like.

## Grid discovery and mapping metrics

- Build a small set of synthetic ERP-like pages: the replica, a two-row header variant, a renamed-header variant, a variant with a second decoy table, and a variant with no editable grid.
- detection_precision and detection_recall: did the extension pick the marks grid, and did it avoid the decoy table.
- mapping_step_rate: the share of pages where the teacher had to map columns. 0 on the replica, 1 on the renamed-header page by design.
- wrong_column_rate: writes into a column the mapping did not name. Must be 0.
- no_grid_fallback: the share of no-grid pages that correctly produced a file instead of writing.
- component_count_coverage: the run must pass on the 2-component and 9-column sheets with no code change, and that is reported as a pass, not a percentage.
- same_first_name_sheets: a sheet with two students sharing a first name and one written as an abbreviation must produce ambiguous_name rows, zero auto-matches, and false_auto_match_rate 0. A single auto-match here fails the whole benchmark.
- spelling_variant_sheets: a sheet with "RITIKA" and "ritikaa" against a roster with one plausible candidate must auto-match, and against a roster with two must not.
- arithmetic_catch_rate and false_arithmetic_flag_rate: sheets with a deliberately wrong total must be caught, and correct sheets must not be flagged.
- copy_error_detection: a sheet with a whole column copied from one value must raise the column warning, and a legitimate column of equal marks must not.
- overwrite_without_confirmation: must be 0. A cell that already held a different value is only replaced after the teacher chooses.

## Reporting rules

- State n for every number, and the date the numbers were produced.
- Never quote a vendor benchmark, a paper's number, or a number from a different sheet set.
- Report the bad numbers: common-mode errors, wrong_committed if it is not 0, and the review load at that threshold.
- Separate extraction from reconciliation in the README, because they fail in different ways.
- Keep the ground truth and the raw results in the repo, under eval/truth and eval/results.

## Live readers

`eval/bench-live.js` runs the same synthetic set through the two real readers and writes `eval/results/bench-live.json`: the model that answered each sheet, per-cell values from each reader, the agreement verdict, and every reader failure.

- Reader A: Gemini via Google AI Studio, free tier. Reader B: a free vision model via OpenRouter. Model names are configuration; the response's own model version is what gets recorded.
- Reader C: Pixtral on Mistral's free tier, optional. It is asked once per sheet and only when A and B disagreed somewhere. It settles a cell only when its reading matches exactly one of the two and clears the confidence floor; the cell records `source: third_reader` and the model. Otherwise the cell stays an exception. C is never a majority vote and never a silent pick.
- Grok is not used: xAI has no free tier for it, Grok needs prepaid credits, and prepaid credits are not purchasable with an Indian payment card. Recorded here so the answer is a fact, not an opinion.
- One request budget per run (`READER_REQUEST_BUDGET`, default 40), a timeout per request, and retry with backoff honouring `Retry-After`.
- A reader that fails or is throttled is recorded as failed, and every cell it owed becomes an exception for the teacher. Those cells are counted separately as `reader_failure_exceptions`, never folded into accuracy as if the reader had answered.
- The live script refuses to run without both keys. It has now run: see the README for the measured numbers and `eval/results/bench-live.json` for the per-sheet record.

### What the live run of 25 December 2026 actually was

- 13 of 13 sheets, 1013 cells, both readers answering, 105.7 seconds per sheet for the pair.
- Reader A: `gemini-3.6-flash` through Google AI Studio, paid tier. Reader B: `gemini-3.1-flash-lite` through Google AI Studio.
- **Reader B is a second model, not a second vendor.** OpenRouter had no credit (`total_credits: 0`), a paid model returned HTTP 402, and the free vision models returned 429 or did not answer within 90 seconds. The OpenRouter code path is unchanged and is what a funded key uses; the two-vendor claim is untested until then.
- **The quota history, because it shaped which models ran.** `gemini-3-flash-preview` hit its daily cap after about 27 requests on 25 Dec: HTTP 429, `retryDelay: 54230s` (about 15 hours). The second key in the vault is on a project with no credit and returns 402, so key failover has no target and no retry can shorten a daily cap. The run above therefore uses `gemini-3.6-flash`, which had quota left. The project is on the free tier, capped at 20 requests per day per model, and a 13-sheet run with two models needs 26, so a full set cannot be read in one day on this tier without a second project or a paid plan.
- **The retry that closed the set.** Sheets 10 and 13 came back with JSON that did not parse on roughly one attempt in two, with thinking on and off, and at an output cap of 65536 and 131072 alike. `readSheetWithParseRetry` in `src/readers/index.js` reads that sheet again with a different thinking budget, up to three attempts, and each attempt replaces the previous one whole, so a retry cannot double-count a cell. The attempt log is kept per sheet in the result file as `parse_attempts`. Four unit tests cover it: a prose answer is retried, a clean answer is not, the attempts are capped, and a retry leaves the cell count unchanged.
- Sheets were read two at a time (`BENCH_CONCURRENCY`). Concurrency changes wall-clock time, not accuracy, but it does change how many sheets a quota lets through, so it is recorded.
- Every failure is in the result file. `reader_failure_exceptions` is reported separately and never folded into accuracy as if the reader had answered.
- What is still not measured: a second vendor, real school sheets (never, by rule), and a paid non-training endpoint.
- Catch rate reads 0.000 because no cell was wrong on the sheets that ran, so there was nothing to catch. A catch rate with a zero denominator is not a result; the stub row shows what the same measure looks like when errors exist.
