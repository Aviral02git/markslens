# Reconciliation

The paper list and the ERP roster are two records of the same class written by different people. Reconciliation is what turns them into one decision per student, and it is the part a judge should probe.

## Normalisation

```
normaliseName(s):
  s = s.toLowerCase()
  s = s.replace(/[.\u2019']/g, "")        // initials and apostrophes
  s = s.replace(/[^a-z0-9 ]/g, " ")         // punctuation out
  s = s.replace(/\s+/g, " ").trim()
  return s

normaliseNumber(s):
  return s.replace(/\D/g, "").replace(/^0+(?=\d)/, "")  // digits, leading zeros dropped
```

## Match order

1. Admission number exact. This is the normal case and it is exact on both sides. A hit here ends the search.
2. Name exact on the normalised form, for rows with no admission number, searched across the whole roster.
3. Name near-miss, only under the rules below.
4. Nothing matched: the row becomes an exception, never an auto-match.

The roll number is carried and never used to match. A register written by hand puts a late-admitted child at the bottom of the paper, so a roll number on the sheet and a roll number in the ERP are not the same fact, and matching on it could hand one child's marks to another. No step in the match uses the position of a row on the paper or in the roster.

## Near-miss rules

- Token overlap: every token of the shorter name must appear in the longer name, in any order.
- Edit distance on the joined form: at most 2 edits for names up to 12 characters, at most 3 above that.
- Initial compatibility: a shortened name such as "Ritika S." may match "Ritika Sharma" only if the initial matches the surname's first letter.
- Uniqueness: the best candidate must be the only one inside the threshold, and the runner-up must score at least 0.15 worse.
- The match is accepted only when all four hold. Otherwise it is ambiguous_name, with both candidates shown.

## When a near-miss is refused

- Two or more candidates inside the threshold: refused, ambiguous_name.
- Best and runner-up too close: refused, ambiguous_name.
- Initial does not match the surname's first letter: refused.
- The admission number exists on the sheet but not in the roster: refused as left_school, and the name is not used to override it.
- The roster row is already taken by another sheet row: refused as duplicate.

## Determinism

Each sheet row is matched on its own against the whole roster, in any order: the sheet order and the roster order can differ in every way, one name skipped, some in order, a middle name written last, a surname written first, and the result does not change. Where two candidates score the same, they are listed in roster order so the same inputs always produce the same decisions and the same audit log; that is a tie-break for reproducibility, not a positional assumption. There is no randomness, no model call and no clock in the matching path.

## Columns that cannot be mapped

A sheet may carry a column the ERP has no component for, and the ERP may show a component the sheet does not. Neither is guessed.

- A sheet column with no matching ERP component becomes an unmapped_column exception, and the teacher either maps it to a component or skips it.
- An ERP component with no sheet column is left untouched, never filled with 0 and never filled with an average.
- A column is written only when its mapping was made by the header text or by the teacher. A column with no mapping is never written.
- The number of components is not a constant anywhere: the run carries whatever count the sheet produced.

## Same name, different spellings, and two students with one first name

The rule has two halves: spelling and case are not different people, but two real candidates are never merged.

- Admission number first, then the name anywhere in the roster. A match on admission number ends the search and needs no human.
- A row the roster cannot place is kept as its own row, with every number it carried, and is never dropped, merged into a neighbour or written.
- A name comparison runs on a normalised form that ignores case, repeated letters and spacing: "RITIKA", "ritikaa", "Ritika" and "Ritika S." all reduce to the same candidate set.
- When the roster holds exactly one plausible candidate, the row auto-matches and the teacher is not asked. A single Ritika in the roster takes "RITIKA" and "Ritika S." without a question.
- When the roster holds two or more plausible candidates, it stays an ambiguous_name exception, showing each candidate with its admission number and roll number, and the teacher picks with one tap.
- Auto-accept needs a margin, not just a top score: the best candidate must be clearly better than the second best on the normalised similarity. If the top two are close, it is an exception even when only one of them is above the threshold.
- The tool never picks by reader confidence, never picks the first candidate alphabetically, and never uses raw edit distance without the uniqueness and margin checks.
- A row with no decision does not commit: the fill button stays locked while any ambiguous row is open.

> **The case to test.** A sheet with "Ritika" and "RITIKA" against a roster holding Ritika Singh and Ritika Sharma. Both rows must become ambiguous_name, both candidates must be shown, and false_auto_match_rate must stay 0. A single auto-match here fails the benchmark.

## Exceptions and their resolutions

*Exception to resolution*

| | Default | What the teacher sees |
| --- | --- | --- |
| left_school | Skip, keep in audit | Name, admission number, the marks found |
| no_mark | Leave blank | Name and the empty component column |
| absent_dash | Absent | The cell crop with the dash |
| ambiguous_name | Pick or skip | Both candidates with roll numbers |
| duplicate | Pick one row | Both rows with their marks |
| crossed_out | Confirm final value | The crop, both values |
| disagree | Pick A, B or type | Both readings with the model name |
| range_fail | Type or accept | The value and the column max |
| unmapped_column | Map or skip | The column header and its values |
| arithmetic_mismatch | Decide which is right | Components sum, the sheet's total, the difference |
| already_filled | Keep old or replace | The current ERP value and the new one, side by side |
| copy_error | Review the column | The column with the repeated value |

## Fill gate

The fill button is disabled until every roster row has a decision: matched with an accepted value, absent, or skipped. The button label carries the remaining count. A partially decided list never fills, because a half-filled grid is the failure the product exists to prevent.

## Worked examples

- "Ritika S." on the sheet, admission number 2214 also on the sheet, roster has 2214 as "Ritika Sharma": matched by admission number, name is irrelevant.
- "Aarav" on the sheet, no admission number, roster has "Aarav Mehta" and "Aarav Nair": ambiguous_name, both shown.
- Roster has 2290 "Mohd. Faiz", sheet has 2290 with a dash: matched, and the component is absent_dash, not 0.
- Sheet has 2311 "Sneha K.", roster has no 2311: left_school, and the name is not used to force a match.
- Sheet lists 2201 twice with different marks: first row matched, second flagged duplicate.

## Unit tests to write first

```
match("2214", "Ritika S.", roster) -> adm_exact, row 12
match("", "Ritika S.", roster with "Ritika Sharma") -> name_near, row 12, score ok
match("", "Aarav", roster with "Aarav Mehta", "Aarav Nair") -> ambiguous_name
match("2311", "Sneha K.", roster without 2311) -> left_school
match("2201", "x", roster with 2201 twice) -> duplicate on the second
match("", "Mohd Faiz", roster with "Mohd. Faiz") -> name_exact after normalise
match("", "R. Sharma", roster with "Ritika Sharma") -> name_near only if the initial matches
match("", "Ritika", roster with "Ritika Sharma", "Ritika Singh") -> ambiguous_name, both candidates
match("", "Ritika S.", roster with "Ritika Sharma", "Ritika Singh") -> ambiguous_name, never a pick
match("2214", "Ritika", roster with 2214 "Ritika Sharma", 2250 "Ritika Singh") -> adm_exact, no ambiguity
```

> **Why this matters.** A wrong auto-match is the only error that reaches the official record silently, so the near-miss path is built to refuse rather than to guess. Its false_auto_match_rate must be 0 in the benchmark, and that number is reported even when it is not flattering.
