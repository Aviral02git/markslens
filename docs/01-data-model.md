# Data model

Five records, all plain JSON, all in the browser except the proxy request. Field names here are the ones the code and the audit log use.

## Types

```
type SheetHeader = {
  session: string;        // e.g. "2026-27"
  subject: string;        // "Mathematics"
  section: string;        // "8-B"
  teacher: string;        // free text, from the sheet
};

type ComponentCell = {
  value: number | null;   // null for dash, blank, illegible
  confidence: number;     // 0..1, the reader's own estimate
  raw: string;            // exactly what was visible, including a crossed-out value
  dash: boolean;          // a dash is written in the cell
  blank: boolean;         // nothing is written in the cell
  crossedOut: boolean;    // a correction is visible
};

type SheetRow = {
  rowIndex: number;       // position on the sheet
  admNo: string;          // as printed, digits kept
  name: string;           // as printed, may be cut short
  marks: Record<string, ComponentCell>; // keyed by component key
};

type RosterRow = {
  rowIndex: number;       // position in the ERP grid
  admissionNo: string;
  rollNo: string;
  name: string;
  hasMark: boolean;       // any component already filled
};

type MatchDecision = {
  rosterRowIndex: number | null;
  sheetRowIndex: number | null;
  status: "matched" | "exception" | "skipped";
  method: "adm_exact" | "roll_exact" | "name_exact" | "name_near" | "none";
  score?: number;         // near-miss score, only when method is name_near
  exception?: ExceptionKind;
  resolutions: Record<string, Resolution>; // component key -> resolution
};

type Resolution = {
  action: "accept" | "override" | "absent" | "skip" | "leave_blank";
  value?: number;
  actor: "agreement" | "human";
  at: string;             // ISO timestamp
};

type AuditRecord = {
  sheetId: string;
  admNo: string;
  component: string;
  readerA: { model: string; value: number | null; confidence: number };
  readerB: { model: string; value: number | null; confidence: number };
  agreed: boolean;
  reconcileStatus: string;
  humanAction: string | null;
  oldValue: number | null;   // what the cell held before the write
  newValue: number | null;
  actor: string;
  at: string;
};
```

## Exception kinds

*Every exception and its one-tap fix*

| | Cause | One tap | Cell written |
| --- | --- | --- | --- |
| left_school | On the sheet, not in the roster | Skip | Nothing |
| no_mark | In the roster, no row or a blank cell | Leave blank | Nothing |
| absent_dash | A dash in the cell | Absent | Is Absent ticked, mark empty |
| ambiguous_name | Two candidates, or a near-miss below the bar | Pick student or skip | Only after the pick |
| duplicate | Same student matched twice from the sheet | Pick the winning row | Only the picked row |
| crossed_out | A correction is visible | Confirm the final value | The confirmed value |
| disagree | The two readers differ | Pick A or B, or type | The picked value |
| range_fail | Value outside the column max, or a wrong half-mark | Type or accept | The corrected value |
| unmapped_column | A sheet column with no ERP component | Map it or skip it | Only after the mapping |
| arithmetic_mismatch | The sheet's total disagrees with its components | Decide which is right | The value the teacher picks |
| already_filled | The ERP cell already holds a different value | Keep old or replace | Only after the choice |
| copy_error | The same value down a whole column | Review the column | Only after the review |

## Invariants

1. A cell is written only when the decision for that row and component has an actor: agreement or human.
2. A dash never becomes 0, and a blank never becomes 0.
3. Totals, Written Test, Total, Grade and GP have no field in any record here, because the product never produces them.
4. Every write appends an AuditRecord first, then writes the cell, so a failed write leaves a record of the attempt.
5. The audit log is append only, and revert writes a new record rather than deleting the old one.

## What is deliberately absent

- No student identifier beyond admission number, roll number and name: no date of birth, no parent contact, no address.
- No photo storage: the image exists in the browser tab for the length of the run and is not written to disk.
- No server-side session: the app keeps the run in memory, so a refresh starts over, which is safer than a stale queue.
