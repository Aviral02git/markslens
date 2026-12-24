# The paper sheet and the ERP grid

The paper and the ERP describe the same class in different shapes. This document is the mapping between them, and the reason one photo is worth six grids.

## The paper sheet

- One sheet is one subject, one section, one session, and it carries every component at once.
- Header block: session, subject (Mathematics), section, and the name of the teacher.
- Columns left to right: row serial, ADM. NO., NAME OF STUDENTS, six component columns each out of 5, then Total FA, Written Test, Total.
- The components on a Mathematics sheet: Conceptual Understanding, Spatial Relationships, Unit Conversion, Procedural Ability, Problem Solving, Mathematical Sensibility. This is an example of what a sheet can carry, not a constant in the code: a two-component sheet and a nine-column sheet are part of the benchmark set.
- Handwriting is casual, in pencil or blue pen. A dash means absent, some cells are blank, some names are cut short.

## The ERP grid

- Filters: Session, Stream, Class, Section, Exam, Order By, Subject.
- Columns: Admission No, Roll No, Name, Is Absent, Leave Type, the component columns for the chosen subject, then Total FA, Written Test, Total, Grade, GP.
- The replica reads its component list from a small config, so the same extension can be shown against a two-column grid and a nine-column grid with no code change.
- One component is open at a time, and the grid is saved per component.
- The roster (Admission No, Roll No, Name) is already on the page, which is why nothing needs to be uploaded.

## Component mapping

*Paper column to ERP field*

| | Paper column | ERP field | We write |
| --- | --- | --- | --- |
| Conceptual Understanding | Same name | Yes, out of 5 |
| Spatial Relationships | Same name | Yes, out of 5 |
| Unit Conversion | Same name | Yes, out of 5 |
| Procedural Ability | Same name | Yes, out of 5 |
| Problem Solving | Same name, may read Problem Solving / Critical Thinking | Yes, out of 5 |
| Mathematical Sensibility | Same name | Yes, out of 5 |
| Total FA | Total FA | No |
| Written Test | Written Test | No |
| Total | Total | No |
| Not on the paper | Grade, GP | No |
| ADM. NO. | Admission No | Used for matching only |
| NAME OF STUDENTS | Name | Used for matching only |

## One photo, six components

1. One photo of the sheet is read once, and every component's marks come out of the same read.
2. The teacher confirms once, including the exceptions, for all six components together.
3. The extension fills the open component's grid, the teacher presses Save, and opens the next component.
4. The same decisions fill the next grid with no second photo and no second confirm.
5. The demo shows two components filling from one photo and says the number out loud.

## Dash, blank, crossed-out

- A dash means absent: the mark cell stays empty and Is Absent is ticked. It never becomes 0.
- A blank cell means not written: no_mark, and nothing is written until the teacher decides.
- A crossed-out value keeps the final value and shows the old one in the crop, for one confirming tap.
- A mark in words in a numeric column becomes an exception rather than a guess.

## Sheet and grid must match

Before writing anything, the extension compares the sheet's session, subject and section with the open grid's filters. A mismatch stops the run and names both values. This is the cheapest guard against the worst class of mistake, marks landing in the wrong class's record.

> **Replica versus real.** The demo grid is a replica built from a description of the ERP, labelled on screen and in the README. It is not the school's system, no login happens, and the Save button in it only shows a toast. Anything about the real ERP's behaviour beyond the described layout is unverified.
