# Validation: the sheet can be wrong too

The paper sheet is a human artefact: a mark written against the wrong row, a total added up by hand, a column copied from the row above. A tool that copies the sheet launders those mistakes into the official record. This layer exists to catch them first.

Framing for the demo and the README: this is not OCR that copies a paper sheet. It is a check that stops a wrong mark becoming an official one, and the sheet's own mistakes are part of what it catches.

## Check 1: the sheet's own arithmetic

- When the sheet prints Total FA, the six component marks must sum to it. A mismatch is arithmetic_mismatch.
- Written Test must sit inside its own printed maximum, and Total must equal Total FA plus Written Test when both are printed.
- Tolerance is 0, or 0.5 where the sheet uses half marks. Anything larger is a flag.
- The exception shows the components' sum, the printed total and the difference, side by side. The teacher decides which is right.
- The tool never corrects the total, never recomputes it, and never writes it. A corrected total is still a wrong record if the correction is ours.

## Check 2: range and plausibility

- Every mark is inside its column's stated maximum, and no mark is negative.
- A value that is absurd for its column, such as three digits in an out-of-5 column, is range_fail rather than a rounded guess.
- A student marked absent with a mark in the cell, or a dash with a value beside it, is a contradiction and an exception.
- The same value repeated down an entire column, for every row, raises a copy_error column warning. It is shown once, with the column, and the teacher reviews it before the column is filled.
- A legitimate column of equal marks is possible, so copy_error is a warning that needs a look, not a block.

## Check 3: against what the ERP already holds

- Before writing, the extension reads the cell's current value.
- Empty: the normal path.
- Same as the new value: skip the write, and say so.
- Different: already_filled, showing the current ERP value and the new one side by side, with keep old or replace. Never a silent overwrite.
- A component that already has marks is a different decision from an empty one, so the app says so before the confirm screen, not after the fill.

## Where validation runs

1. Extraction sanity: JSON shape, component keys, range per column.
2. Sheet arithmetic: totals against components, per row, before anything is commit-ready.
3. Column plausibility: the copy_error check, once per column, before the column is filled.
4. Reconciliation: identity, as docs/03 describes.
5. Cell state: the current ERP value, at fill time, per cell.
6. The fill gate opens only when every one of these is clear for that row and column.

## What is never done

- Never correct a printed total, and never recompute one.
- Never overwrite an existing ERP value without a human choice.
- Never drop a row because the sheet is inconsistent: the inconsistency is the finding.
- Never treat a warning as a pass.

## Benchmark cases and metrics

- Two sheets with a deliberately wrong Total FA, one by one mark and one by a transposed digit.
- Two sheets with a whole column copied from one value, and one legitimate sheet where many students genuinely share a mark.
- Two runs against a grid that already holds marks, one where the new value matches and one where it differs.
- arithmetic_catch_rate, false_arithmetic_flag_rate, copy_error_detection and overwrite_without_confirmation, the last of which must be 0.

> **Why this matters most.** Every other layer guards against our own reading. This one guards against the source, and a judge who has taught a class will recognise it immediately.
