# Build log

Every line here is written when the thing happened, not later. The point is to make the pre-window and post-window boundary auditable, so the README's disclosure can be checked against it.

Window: kickoff Sunday 27 Dec 2026, 7:00 PM IST. Submission Monday 28 Dec 2026, 7:00 PM IST.

## Before the window (written before 27 Dec 7:00 PM IST)

- 24 Dec, evening: two File pages (the 24-hour plan, and the photo-to-ERP marks plan) and a technical documentation set, all written before the window and disclosed as such.
- 24 Dec, 9:20 PM onward: the work below. It is product code, so it is pre-window product code, and the README says so plainly. Nothing here is hidden or backdated.

## Log

- 24 Dec 2026, 9:20 PM IST: repo skeleton created at /workspace/marks. Decision recorded: build now on the user's instruction, keep this log, disclose every pre-window artefact in the README. Risk accepted and named: if the organizers' unpublished eligibility rules require all code to be written inside the window, this pre-window code is a disclosure problem, not a hidden one. The docs already say the rules published at kickoff override the plan.
- 24 Dec, 9:2x PM: synthetic sheet generator started. Handwriting is simulated with a jittered font, not a handwriting face; recorded as a limitation, because it makes the benchmark a lower bound on difficulty rather than a measurement of real handwriting.
- 24 Dec, 9:22 PM: replica grid committed. Config-driven component lists (two, six, nine), grouped component header row, controlled inputs that re-render from state every 1.2s, Save that only shows a toast. Screenshots: replica/shot-single.png, replica/shot-all.png.
- 24 Dec, 9:23 PM: extraction contract, agreement engine, reconciliation and validation modules written. Node unit tests: 19 pass. Findings recorded: a single plausible candidate auto-matches a spelling or case variant; two candidates stay ambiguous with both shown; admission number beats a name that points elsewhere.
- 24 Dec, 9:23 PM: benchmark harness run over the 13 generated sheets with stub readers. Totals: 1013 cells, agreement 0.88, 19 common-mode errors committed by agreement alone, arithmetic gate sends 17 rows to a human and leaves 2 rows still wrong. That last number is the honest one: agreement plus arithmetic does not reach zero, which is why the audit log and the human step exist.
- 24 Dec, 9:24 PM: grid discovery and cell writing implemented and exercised in a browser against the replica: 13 checks pass, including one, six, nine and two component columns, read-back, survival of a framework re-render, a plain .value assignment being reverted (which is why the native setter is required), revert, and the save guard seeing the teacher's own Save click. Fill demo screenshot: test/fill-demo.png.
- 24 Dec, 9:24 PM: bug found and fixed by the harness, worth recording: substring matching classified "Procedural Ability" as the absent column (it contains "ab") and "Problem Solving" as leave type (it contains "lv"). Classification is now whole-word only. Without the harness this would have written marks into the wrong column.
- 24 Dec, 9:25 PM: still to build: the two live model readers (needs keys), the confirm screen, the file export, and the mapping step UI. Everything else listed above runs.
- 24 Dec, 9:27 PM: confirm screen built and run. It loads a sheet, runs both stub readers, shows only the exceptions (crossed-out cells to confirm, blanks, absences, disagreements, arithmetic mismatches, ambiguous names, roster-only rows, columns the open grid does not have), keeps the Fill button locked until every row has a decision, fills only the component whose grid is open, reads every cell back, and exports a MarksList CSV. Screenshots: app/confirm.png (26 decisions left) and app/confirm-filled.png (every row decided, 11 cells written for Conceptual Understanding, 60 waiting for their component's grid).
- 24 Dec, 9:27 PM: still to build: the one-time column mapping UI, the file export inside the extension panel, and the live two-model readers (needs keys).
- 24 Dec, 9:29 PM: one-time column mapping screen built (app/map.html, app/map.js) against a fixture page whose headers our vocabulary does not know ("Sr.No", "Unique ID", "Pupil", "FA-I".."FA-VI", "FA Sum", "Paper", "Final"). It guesses roles from the column values rather than the header, refuses to save until it has a student column and at least one marks column, and stores the mapping keyed by the header-row signature. Verified as a round trip: first visit saves the mapping, a fresh page load with no parameters comes back "mapping already saved for this grid", reading 6 marks columns and 12 rows. Screenshots: app/map-unmapped.png, app/map-saved.png.
- 24 Dec, 9:29 PM: the mapping screen is not yet wired into the extension panel; that and the file export inside the panel are next.
