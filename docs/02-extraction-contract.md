# Extraction contract

Two readers, one contract. The same photo goes to two different vision models with the identical prompt, and neither sees the other's output.

## The prompt

```
You read a school marks sheet for one subject and one section. Return JSON only.
{"header": {"session": "", "subject": "", "section": "", "teacher": ""},
 "components": [{"key": "conceptual_understanding", "header_text": "", "max_marks": 5}],
 "sheet_totals": {"total_fa": null, "written_test": null, "total": null},
 "rows": [{"adm_no": {"value": "", "confidence": 0.0},
           "student_name": {"value": "", "confidence": 0.0},
           "marks": {"conceptual_understanding": {"value": null, "confidence": 0.0, "raw": "", "dash": false, "blank": false}},
           "crossed_out": false, "illegible": false}],
 "sheet_confidence": 0.0, "warnings": []}

Rules:
- confidence is your own 0.0-1.0 estimate for that field, not the sheet's.
- Read the component column headers from the sheet and use them as keys. There may be two, six or ten columns; never assume a count or an order.
- A mark may be one or two digits. A half mark only where the sheet shows one.
- A dash in a cell means absent: set dash true, value null. Never return 0 for a dash.
- A cell with nothing written: set blank true, value null. Do not guess.
- Crossed-out cell: set crossed_out true, put the final visible value in "value", the crossed-out one in "raw".
- Never rescale. If a column max is not 5, report the max you see and put the header text in header_text.
- Never invent a row. Do not return names that are not visible in the image.
- Do not compute Total FA, Written Test or Total. If the sheet prints them, report each as printed under sheet_totals so the sheet's own arithmetic can be checked. Never correct them.
```

## Field rules

- Component keys come from the sheet's own header text, normalised to snake case, and the number of components is whatever the sheet shows. Two, six or ten columns are all normal. If a header is unreadable, the component key is left out and a warning is raised, rather than guessed.
- Admission number is returned as printed, digits only, leading zeros kept. It is the matching key, so it is never repaired by the reader.
- Name is returned as printed, including a shortened form such as "Ritika S.". The reader does not expand names.
- A mark is one or two digits, a half mark where the column allows it, a dash, a blank, or a crossed-out value. The reader reports what it sees, and the code makes no assumption about a single-digit convention.
- sheet_confidence is the reader's overall estimate and is used only to decide whether to ask for a crop pass, never to skip the human.

## Confidence, and what it is not

Confidence is the reader's own number, so it is not comparable across models and it is not a probability of correctness. The agreement rule uses the lower of the two numbers as a gate, and the benchmark measures how often a high-confidence field is still wrong. That measured number, not the self-report, is what the README quotes.

## The crop pass

1. Take every component cell where the two readers differ, or where both report low confidence, or where a sanity check failed.
2. Crop that single cell with a small margin and upscale it.
3. Send the crop to both readers with the same one-value question and the column max.
4. Accept the crop result only when both agree. Otherwise the row stays an exception.
5. Log both the whole-sheet and the crop readings in the audit record.

## Validating a response

1. Parse as JSON. A non-parsing response is a failed read, not an empty one.
2. Check every component key against the expected six. An unknown or missing key stops the run with a named error.
3. Check every mark is null or inside 0 to max_marks. Out-of-range becomes a range_fail exception, never a clamp.
4. Check every row has an admission number or a name. A row with neither is dropped with a warning.
5. Check the header block has a session, subject and section. Without them the run cannot be matched to a grid.

## What is never inferred

- A component the sheet does not show, and a column the ERP does not name.
- Total FA, Written Test and Total: they are read from the sheet only to check the sheet's own arithmetic, and they are never computed, corrected or written.
- Grade and GP: derived by the ERP's own scheme, so we leave them blank.
- Absent from a blank cell: a dash means absent, a blank means not written. They are different exceptions.
- A full name from a shortened one: matching handles it, the reader never expands it.
- A mark from a word, in a numeric column: it becomes an exception the teacher resolves.

## Totals are read, not computed

The sheet prints Total FA, Written Test and Total. Those numbers are read as printed and used only to check the sheet against itself. They are never computed, never corrected, and never written into the ERP.

- A printed total that disagrees with the components is an arithmetic_mismatch exception, not a correction.
- A missing total is not an error: the check simply does not run for that row.
- If the readers disagree on a printed total, the crop pass covers it like any other cell.

## Cost per sheet

Measured on the 25 December 2026 run: 102875 tokens from reader A and 84661 from reader B over 13 sheets, which is about 14426 tokens per sheet for the pair. At the Google AI Studio list price checked on 25 December 2026 that is about $0.0335 per sheet, so a 13-sheet set costs about $0.4359. Tokens are measured from the returned usage numbers; the money figure is computed from those tokens and the list price, and it says so rather than pretending to be a bill.

> **Unverified.** Model names and list prices were checked on 25 December 2026 and can change. The price is per million tokens on the paid AI Studio tier; the free tier has its own quota and its own rules about training on what it is sent.
