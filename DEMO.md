# Demo script

Target: under 3 minutes, recorded in one take, no live school system, no real student data. The hook lands inside the first 20 seconds.

Everything shown runs from this repo: the replica grid is labelled "demo only" on screen, and the sheets are synthetic.

## 0:00 to 0:20 - the hook

Say: "A teacher has 42 students and six components to type into the ERP. 252 numbers, one typo each way, and it lands in the official record. Two AI models read the sheet, and this is the part that matters: when they agree and are both wrong, nothing catches it. So nothing gets written until a human has seen every exception."

On screen: the paper sheet photo (synthetic, sheet-01) filling the left of the confirm screen.

## 0:20 to 0:50 - the problem, measured

Say: "Two readers, same photo. They agree on 88 per cent of cells. On 19 cells they agreed and were both wrong. That is the number an OCR demo does not show you."

On screen: `eval/results/bench.json`, the row `common_mode_errors: 19`. Say plainly that these numbers are from stub readers over generated truth until the live readers are in, and that the label comes off only when the real run replaces them.

## 0:50 to 1:40 - one photo to every component

- Press "Run both readers". The decision list fills with exceptions only, never the whole sheet.
- Point at a card: "Faiz Rao, crossed out on the sheet, reader A says 2, reader B says 1. It shows both and asks."
- Confirm 2. Point at the next: "Diya Rao, blank on the sheet. Leave blank, not zero."
- Show the Fill button still locked with cards left: "It will not write while a row is undecided."

## 1:40 to 2:10 - the write, and the read-back

- With every row decided, press "Fill the grid". The replica grid cells get written.
- Say the status line out loud: "11 cells written and read back for Conceptual Understanding, 60 waiting for their component's grid. It read every cell back from the page rather than assuming the write landed."
- Press Revert once to show it can be undone, then Fill again.

## 2:10 to 2:30 - any ERP

- Open the unfamiliar grid (test/panel.html). The panel says "headers not recognised" and lists the columns.
- Map three columns, save. "One mapping per grid, remembered. Second sheet asks nothing."
- Press Export MarksList: the CSV opens with unwritten cells left blank.

## 2:30 to 2:45 - what it refuses to do

Say, over the panel: "It never logs in, it never presses Save, and it never touches Total, Grade or GP. The teacher presses Save, in their own session, or nothing is saved at all."

## 2:45 to 3:00 - close

Say: "MarksLens. A wrong mark does not become an official one."

## Recording notes

- 1440 by 900 window, browser zoom 100 per cent, so text is legible on a phone.
- Record the confirm screen and the panel in the same take; cut nothing that shows a lock or a refusal.
- If the live readers are not in by recording time, say "stub readers" on camera when the pill says it. Do not edit the label out.
- Keep `BUILD-LOG.md` open in a tab: if a judge asks what was built before the window, the dates are there.
