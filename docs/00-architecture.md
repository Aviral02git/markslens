# Architecture

Four layers, each with one job, and a hard boundary between what runs in the teacher's browser and what runs on a server.

## The four layers

1. Extraction. A photo of the paper marks list goes to two vision models through a server proxy. Each returns the same JSON contract (docs/02). Agreement is computed locally.
2. Roster. The extension reads the roster (Admission No, Roll No, Name) from the ERP grid the teacher already has open (docs/04).
3. Reconciliation. Sheet rows are matched to roster rows. Matched rows with agreeing marks are ready. Everything else becomes a named exception (docs/03).
4. Fill. The extension writes the decided marks into the grid for one component, highlights them, and stops before Save. The teacher presses the ERP's own Save and moves to the next component.

## What runs where

- In the extension: roster read, header detection, row mapping, cell writes, revert, the save and submit guard. No model calls.
- In the confirm app (browser): the photo picker, the two model calls via the proxy, the agreement engine, the exception screen, the audit log. The roster arrives from the extension, never from a server.
- In the proxy: the model API keys, request shaping, per-teacher rate limiting, and nothing else. It does not store photos, rows or rosters.
- In the ERP page: the session the teacher opened, the roster, the grid, and the Save the teacher presses.

## Any ERP, any column count

- Grid discovery is generic: header vocabulary scoring across candidate tables, no column index and no page path.
- The component count is discovered from the sheet's headers each run. Nothing assumes six, or Mathematics, or a single-digit mark.
- An unrecognised ERP gets a one-time column mapping step, remembered per site and grid signature, and skipped when detection confidence is high.
- Per-ERP adapters (AWES first) are an optimisation over the generic path, never a requirement of it.
- An ERP with no fillable grid gets a file in that ERP's own template, or the generic MarksList shape.
- Only AWES is verified. The generic path is exercised on the replica and on synthetic pages.

## Trust boundaries

*What lives where*

| | Lives in | Never |
| --- | --- | --- |
| Sheet photo | Teacher's browser, sent to the proxy for the two reads | Stored on the server, written to the repo, used in the demo |
| Extracted rows | Teacher's browser memory and the audit log | Sent to any ERP endpoint |
| Roster | The ERP page and the extension's tab memory | Sent to the proxy or any server |
| Model keys | Proxy environment only | The extension, the browser, the repo, a video frame |
| Cell writes | The open ERP page, one component at a time | Save, Submit, totals, Grade, GP |

## A run, step by step

1. Teacher photographs the paper sheet and picks the class, section and component set in the confirm app.
2. The app sends the image to the proxy twice, once per model, and receives two JSON payloads.
3. The extension sends the roster it read from the grid to the app (postMessage, same origin allowed list).
4. The app reconciles, shows agreed rows as a count, and opens only the exceptions.
5. The teacher clears the exceptions. The fill button unlocks when every row has a decision.
6. The extension writes component one's cells, highlights them, and stops. The teacher presses Save in the ERP.
7. The teacher opens component two. The same decisions fill it, with no second photo and no second confirm.

## What never leaves the browser

- The roster, including every student's name and admission number. It is read and used in the tab, and never posted anywhere.
- The mapping from a student to a cell. The proxy sees a photo and returns text; it never learns which child is in which row.
- The teacher's ERP session, cookies and credentials. The extension uses the page that is already open and reads nothing about the session itself.

## Failure modes and what happens

- Proxy down or a model times out: the app says which reader failed and offers a retry, and never falls back to a single reader silently.
- Grid header not found or ambiguous: the extension stops and names the missing header instead of guessing a column.
- The sheet's session, section or subject does not match the open grid: the extension refuses to write and says what mismatched.
- The DOM changed and a row cannot be located: that row is skipped and listed, never written blind.

> **Unverified.** The real ERP DOM, whether its inputs are React or Angular controlled, and whether the component grids open in separate pages or the same page with a switcher. Everything here is written to work either way, and the replica is labelled as a replica.
