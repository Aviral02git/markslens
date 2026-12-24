# Privacy, rules and disclosure

The event rules were read on 24 Dec 2026 and are quoted here as published. Where a rule is ambiguous, the stricter reading is taken and the reading is written down.

## Rules as published

- #event-rules, in full: "Follow the community rules."
- "Respect teammates, use authorized tools and datasets, and never include real student data or credentials."
- "Official eligibility, judging criteria and event-specific rules will be published by organizers."
- #rules: no real student names, emails, grades or school records in the server, and English in Discord.

## What that means for this build

- Every sheet, roster, name and admission number in the repo, the demo, the benchmark and the video is generated. No real school data anywhere.
- The seven real sheet photos used as layout reference stay out of the project, the benchmark set, the video and any screenshot. They are not copied, not stored, and not shown.
- The ERP grid in the demo is a replica we built, labelled on screen and in the README. We never log into the school system.
- No credentials in the repo, the extension, the video or a screenshot. Model keys live in the proxy's environment.
- Eligibility, judging criteria and deliverables are not published yet. They are re-read at 7 PM on 27 Dec and override anything here.

## Data hygiene

- Photos of sheets exist only for the length of a run in the browser tab. Nothing is uploaded to storage.
- The audit log holds admission numbers and marks, never names plus marks together in a file that leaves the browser.
- The repo's synthetic sheets use generated names, and the README says so next to the eval folder.
- No school name, no school logo, no teacher's real name in the repo or the video.

## Replica labelling

- A fixed banner on the replica: "Replica of the school ERP grid. Demo only, not the school system."
- The same sentence in the README, in the architecture doc and in the video's description.
- The replica's Save only shows a toast, and the demo says that the teacher pressed it, not the extension.

## What the video must show and say

- That the sheets are synthetic, on screen or in the first 20 seconds.
- That the grid is a replica, while the grid is on screen.
- That the extension never logs in and never presses Save, at the moment the teacher presses Save.
- That AWES is the only ERP we verified against, and the generic path is tested on the replica and on synthetic pages, whenever the any-ERP claim is made.
- That the benchmark numbers are ours, on our own sheets, when the numbers appear.
- That the component count comes from the sheet, whenever the demo moves between the two-component and the six-component sheet.

## README disclosure

```
Submitted to the Dumroo Hackathon, 27-28 Dec 2026.
Product code in this repo was written on 24 Dec 2026, before the window, and is disclosed as such here and in BUILD-LOG.md, which is dated line by line.
This documentation set was also written before the window and is disclosed as such.
AI use: two vision models read each sheet; a human decides every disagreement and every exception; code written with an assistant.
The ERP grid in the demo is a replica we built, labelled on screen. No login to any school system.
All sheets, rosters and names are synthetic. No real student data appears anywhere.
Benchmark numbers are ours, measured on our own synthetic sheets, not vendor benchmarks.
```

> **Stricter reading.** The rules do not yet say how pre-window work must be disclosed, so we disclose the documentation itself, keep every artefact dated, and list anything that came from before the window in the README. If the organizers publish a different requirement at kickoff, it replaces this section and the README says which version applied.

## Free tiers and what may be sent to them

The readers run on free tiers while the product is being proven: Gemini through Google AI Studio, and a free vision model through OpenRouter. Free tiers commonly use submitted content to improve their models.

- Only synthetic sheets go to a free tier. Never a real school sheet, never a real student name, on any tier, free or paid.
- The demo set is synthetic for the same reason, and it is labelled on screen.
- A school's own deployment points the same code at an endpoint that does not train on its data; the code takes the model and the endpoint from configuration so that swap is a setting, not a rewrite.
- Every reader response records the provider and the model version that answered, so the benchmark report can name what actually read the sheet.
