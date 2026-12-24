# Any ERP: discovery, mapping, fallback

The grid path is generic. Nothing in it is built around one product, one subject or one column count. AWES is the first adapter and the only system verified against; every other ERP goes through the generic path described here, and an ERP with no fillable grid gets a file instead.

## Header vocabulary

Discovery works from a synonym list, not from a fixed layout. The list is data, so adding a new ERP's wording is a one-line change, not a code change.

*Field to header synonyms (starting list)*

| | Synonyms |
| --- | --- |
| admission number | admission no, adm no, admn no, adm. no, admission number, reg no |
| roll number | roll no, roll number, roll, r.no |
| student name | name, student name, name of students, name of student, pupil name |
| marks | marks, mark, score, obtained, obtained marks, fa marks |
| grade | grade, gr, g |
| gp | gp, grade point, grade points |
| absent | is absent, absent, ab |
| leave type | leave type, leave, lv |

## Grid scoring

1. Collect every candidate table, including nested ones and tables inside virtualised lists.
2. Normalise the first two header rows: lowercase, strip punctuation, collapse spaces.
3. Score each candidate by the number of distinct fields it can name from the vocabulary, with a bonus for an identity field and a marks field.
4. Require an identity field (admission, roll or name) and at least one marks or component field. A table with headers but no identity column is not a marks grid.
5. Accept only when the best candidate beats the runner-up by a clear margin. A tie is a mapping step, not a coin toss.
6. Never use a column index, a page path, a CSS class or a pixel position to choose a grid.

## The mapping step

1. The extension outlines the header cells it found and asks, in order, which is the admission number, which is the name, and which are the components.
2. The teacher clicks headers. Each click is one field. The whole step is seconds and happens once per ERP.
3. A component the teacher does not name is not written, and a column the teacher names as something else is never written as marks.
4. The mapping is saved per origin plus a grid signature: the normalised header text list plus the column count.
5. If the ERP changes its headers or its column count, the signature changes, the step returns, and the old mapping is not applied to new columns.
6. The mapping is stored in the extension's own storage for that origin. It holds no student data, only field to column position.

## Adapters

- An adapter supplies a known mapping and a known grid selector for one ERP, so the mapping step is skipped.
- The AWES adapter is the first and the only one verified against a real system.
- An adapter never gains a privilege the generic path lacks: it cannot write an unmapped column, cannot write a mismatched session, section or subject, and cannot press Save.
- If an adapter's selectors stop matching, it falls back to the generic path and says so, rather than failing silently.

## The file route

1. If no candidate passes the score, or the page exposes no editable marks cells, the extension says it cannot fill this grid.
2. It looks for the ERP's own import template: a download link on the page, or one named in the page's help text.
3. If a template is found, the decided rows are written into that template's own column order.
4. Otherwise the generic MarksList shape is used, one row per student per component (docs/08).
5. The teacher uploads the file in the ERP. The run records that the file route was used, so the demo can show both paths.

## Column count is discovered, never assumed

- Two component columns, six, or ten: the count comes from the sheet's headers on every run, and from the grid's headers on every fill.
- Marks may be one or two digits, and a half mark only where the sheet shows one.
- A sheet column with no ERP component is an unmapped_column exception, not a silent drop.
- An ERP component with no sheet column is left untouched, never filled with 0 or an average.
- The benchmark includes a two-component sheet and a nine-column sheet, so a hidden assumption shows up as a failure rather than a surprise in the demo.

## What still holds on an unknown ERP

- No writing into a column the extension was not told is a marks column.
- No writing when the sheet's session, subject or section does not match the page.
- No Save, no Submit, no login, no captcha, no OTP.
- No totals, no Grade, no GP.
- No row that is undecided, ambiguous or unmatched.
- No first-name guess: when the roster holds two students with the same first name, the row is an exception with both candidates shown.

## The honest claim

For the demo and the README, say exactly this and no more.

```
Works on any ERP that shows the marks grid as a table on the page, with one short mapping step the first time on a new ERP, and a file export for the ERPs that cannot be filled.
AWES is the only ERP we verified against. The generic path is tested on our replica and on synthetic pages, not on other live school systems.
Nothing assumes a fixed number of components: two, six or ten columns all work, and the count is read from the sheet.
```

> **Unverified.** Every ERP except AWES. The synonym list, the scoring rule, the mapping step and the file route are designed to be safe on an unknown grid, but they have been exercised only on the replica and on synthetic pages built for the benchmark.
