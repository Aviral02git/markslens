# Extension design

A Manifest V3 content script that runs on the school's ERP origin, reads the roster, writes one component's marks, and stops. It has no login, no credentials and no model keys.

## Manifest

```
{
  "manifest_version": 3,
  "name": "Marks capture (demo)",
  "version": "0.1.0",
  "permissions": ["scripting", "activeTab"],
  "host_permissions": ["https://<erp-host>/*"],
  "content_scripts": [{
    "matches": ["https://<erp-host>/*"],
    "js": ["content.js"],
    "run_at": "document_idle"
  }]
}
```

## Finding the grid, on any ERP

1. Collect every candidate table on the page, including nested and virtualised ones.
2. Read the first two header rows of each and normalise the text: lowercase, strip punctuation, collapse spaces.
3. Score each candidate by how many fields it can name, using a synonym vocabulary: admission number, adm no, admn no, admission no, roll no, roll number, student name, name of students, marks, mark, score, grade, gp, is absent, leave type.
4. Accept the highest-scoring candidate only when it carries an identity field (admission or roll or name) and at least one marks or component field, and when it beats the runner-up by a clear margin.
5. Read the component columns from that table's headers, whatever their number, and match them to the sheet's component keys by normalised header text.
6. If confidence is high, carry on. If a required field is missing, two candidates tie, or a component cannot be matched, do not guess: open the mapping step.

## The one-time mapping step

- The extension highlights the header cells it found and asks the teacher to click the one that is the admission number, the name, and each component, in order.
- It takes seconds, it happens once per ERP, and it is the honest answer for a system whose vocabulary we do not know.
- The result is stored as a mapping record keyed by origin plus a grid signature, and reused silently on the next visit.
- The grid signature is the normalised header text list plus the column count. If the ERP changes its columns, the signature changes and the step returns rather than the old mapping silently applying to new columns.
- A mapping record never includes a column the teacher did not name, so a marks column cannot be invented.

## Adapters as an optimisation

- An adapter is a small module that supplies a known mapping and a known grid selector for one ERP, so the teacher skips the mapping step.
- The AWES adapter is the first and the only one verified against a real system, and even it falls back to the generic path if its selectors stop matching.
- No adapter may write a column the generic rules would refuse, and no adapter may press Save.
- A new ERP is a mapping record first, and an adapter only if someone wants to remove the step.

## When there is no fillable grid

If no candidate table passes the score, or the page exposes no editable marks cells, the run switches to the file route: the decided rows are exported in that ERP's own import template when the page or its help offers one, otherwise in the generic MarksList shape (docs/08). The teacher uploads it in the ERP. The extension says plainly that it could not fill the grid, instead of trying harder.

## Writing a cell safely

```
function setCellValue(el, value) {
  const proto = el instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  setter.call(el, String(value));
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
```

- The native setter bypasses React's own value tracker, so the framework's state actually updates. A plain el.value assignment is silently reverted on the next render.
- Both input and change are dispatched, because different frameworks listen to different ones.
- The write is verified by reading the value back after a short delay. A mismatch marks the row failed and leaves the original value in place where possible.
- Every written element gets a data attribute and a visible outline, so the teacher can see exactly what the extension touched.

## Row mapping

1. For each decision, find the grid row whose admission number matches. Fall back to roll number, then to the normalised name.
2. If zero rows match, or more than one does, skip that decision and add it to a visible list of unwritten rows.
3. Write only the column recorded for that component. Never write a column whose header was not matched.
4. After all writes, report counts: written, skipped, failed.

## Is Absent and Leave Type

- absent_dash writes nothing into the mark cell and ticks Is Absent for that component row.
- Leave Type is set only when the sheet itself names a leave, never inferred from a blank.
- A no_mark decision leaves both the mark and Is Absent untouched, so the teacher's own record is not overwritten by our silence.

## Revert

Before writing, the extension stores the previous value of each cell it will touch. Revert restores those values, dispatches the same input and change events, removes the highlights, and appends a revert record to the audit log. Revert is available until the teacher presses Save, and the extension says so on screen.

## Save and submit guard

- The extension never clicks a button. It has no code path that dispatches a click on Save, Submit, Update or Finish.
- A capture-phase click listener on the page checks whether the target looks like a save or submit control and, if so, records that the teacher pressed it, which is what closes the run in the audit log.
- The guard never blocks the click. The teacher's own action is theirs.

## Message passing and keys

- The app and the extension exchange JSON over postMessage, restricted to the two allowed origins.
- No API key, token or credential is ever placed in extension storage, and there is no fetch to a model API from the content script.
- The extension talks only to the ERP host and to the app's own origin.

## Never-do list

- Never log in, never solve or bypass a captcha, never request or fill an OTP. AWES requires a captcha plus a 6-digit OTP on every login, email and mobile, with no resend, so a design that signs in for the teacher is dead on arrival.
- Never press Save or Submit, and never call the ERP's own save endpoint directly.
- Never write Total FA, Written Test, Total, Grade or GP.
- Never create a row, reorder rows, or edit Name, Roll or Admission No.
- Never write a row that is undecided, ambiguous, unmatched or failed validation.
- Never write a component column that the sheet did not name, or a grid whose session, section or subject does not match the sheet.
- Never hold a key, never call a model API, never read cookies or session storage.

## Testing on the replica

1. Load the unpacked extension and open the replica grid.
2. Check header detection with the grouped component header row, then with the component switcher.
3. Write one component, confirm the highlights, then revert and confirm the values return.
4. Run the two-row and the sticky-column cases, and a case where a header is renamed to prove the extension stops instead of guessing.
5. Press the replica's Save and confirm the toast, and confirm the extension recorded the press and did nothing else.

> **Unverified.** The real ERP's DOM and framework. The header-based detection, the native setter and the read-back check are chosen because they survive either React or Angular, but they are proven on the replica only.

## What the teacher actually has to decide

The default order is fill first, verify after: every number the readers produced goes into the grid in one action, the cells worth a second look are marked in place in amber with the reason on the cell, and one line above the grid counts them ("11 cells need a check") with a next button that walks the list. Save is allowed with those cells still marked, and both exports carry the list, so the check can happen later than the entry. A teacher's work is then proportional to the exceptions, not to the class.

The strict order is still there as the other option, for anyone who wants nothing written before a person has seen it. In that order the confirm screen asks about cells where a person adds something:

- A cell both readers agree on is accepted without a card, including an agreed dash or blank. The screen counts those separately ("73 cells agreed, no decision needed") so the number is visible rather than hidden.
- A card appears for a reader disagreement, a cell either reader was unsure about, a crossed-out entry, an ambiguous or missing name, a column the open grid does not have, and a total that does not add up.
- **Accept all agreed** resolves the low-confidence and empty-cell cards in one click. **Fill all agreed** accepts and writes in the same action. Both leave real conflicts unwritten and say how many cells are still waiting.
- Crossed-out entries are never bulk-accepted: which value the paper meant is a judgement only the teacher can make.
