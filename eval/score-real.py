#!/usr/bin/env python3
"""Score the readers against a real sheet, by hand.

Two steps, because a real sheet has no generated ground truth:

  1. make a blank sheet of cells to fill in by hand
       python3 eval/score-real.py template --components 6 --rows 14 --out eval/real/sheet-a-truth.csv
     or from a reader's own answer, so the row and column names are already there:
       python3 eval/score-real.py template --from eval/real/sheet-a-reader-a.json --out eval/real/sheet-a-truth.csv

  2. score the two readers against what the teacher typed
       python3 eval/score-real.py score --truth eval/real/sheet-a-truth.csv \\
           --a eval/real/sheet-a-reader-a.json --b eval/real/sheet-a-reader-b.json \\
           --out eval/real/sheet-a-score.json

The CSV has one row per cell: adm_no, component, value. value is the number on
the paper, "absent" for a dash, "blank" for an empty cell, or "unreadable" for a
cell nobody can read. Anything else is treated as a number.

A cell counts as verified only when the teacher filled it in. Unfilled cells are
reported as unverified, never as correct.
"""
import argparse
import csv
import json
import os
import sys

ABSENT = {"absent", "a", "-", "—", "dash"}
BLANK = {"blank", "", "empty"}
UNREADABLE = {"unreadable", "illegible", "?", "unread"}


def norm(value):
    if value is None:
        return None
    text = str(value).strip().lower()
    if text in ABSENT:
        return "absent"
    if text in BLANK:
        return "blank"
    if text in UNREADABLE:
        return "unreadable"
    try:
        num = float(text)
        return int(num) if num == int(num) else num
    except ValueError:
        return text


def reader_cells(path):
    """Flatten one reader's JSON into {(adm_no, component): value}."""
    data = json.load(open(path))
    if "response" in data:          # a bench-live style record
        data = data["response"]
    keys = [c.get("key") for c in data.get("components", [])]
    labels = {c.get("key"): (c.get("header_text") or c.get("key")) for c in data.get("components", [])}
    cells = {}
    for row in data.get("rows", []):
        adm = norm((row.get("adm_no") or {}).get("value"))
        for comp, cell in (row.get("marks") or {}).items():
            if cell is None:
                continue
            if cell.get("dash"):
                value = "absent"
            elif cell.get("blank"):
                value = "blank"
            else:
                value = norm(cell.get("value"))
            cells[(str(adm), comp)] = {
                "value": value,
                "label": labels.get(comp, comp),
                "confidence": cell.get("confidence"),
                "crossed_out": bool(cell.get("crossed_out"))
            }
    return cells, keys, labels


def cmd_template(args):
    rows, comps = [], []
    if args.from_path:
        data = json.load(open(args.from_path))
        if "response" in data:
            data = data["response"]
        comps = [c.get("key") for c in data.get("components", [])]
        for row in data.get("rows", []):
            rows.append((str(norm((row.get("adm_no") or {}).get("value"))),
                         (row.get("student_name") or {}).get("value") or ""))
    else:
        rows = [(str(1000 + i), "") for i in range(args.rows)]
        comps = ["c%d" % (i + 1) for i in range(args.components)]
    with open(args.out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["adm_no", "name", "component", "value", "note"])
        for adm, name in rows:
            for comp in comps:
                w.writerow([adm, name, comp, "", ""])
    print(json.dumps({"template": args.out, "rows": len(rows), "components": len(comps),
                      "cells": len(rows) * len(comps)}, indent=1))
    return 0


def cmd_score(args):
    truth = {}
    with open(args.truth, newline="") as f:
        for r in csv.DictReader(f):
            value = norm(r.get("value"))
            if value in (None, ""):
                continue                      # not verified by hand
            truth[(str(norm(r.get("adm_no"))), r.get("component"))] = value

    a_cells, a_keys, a_labels = reader_cells(args.a)
    b_cells, b_keys, _ = reader_cells(args.b)

    per_cell, counts = [], {"verified": 0, "unverified": 0, "a_right": 0, "b_right": 0,
                            "agreed": 0, "agreed_wrong": 0, "disagree": 0, "a_missing": 0, "b_missing": 0,
                            "unreadable_truth": 0}
    for key, value in sorted(truth.items()):
        adm, comp = key
        a = a_cells.get(key, {}).get("value")
        b = b_cells.get(key, {}).get("value")
        counts["verified"] += 1
        if value == "unreadable":
            counts["unreadable_truth"] += 1
            per_cell.append({"adm_no": adm, "component": comp, "truth": value, "a": a, "b": b,
                             "verdict": "not_scored_unreadable"})
            continue
        if a is None:
            counts["a_missing"] += 1
        if b is None:
            counts["b_missing"] += 1
        a_ok = a == value
        b_ok = b == value
        counts["a_right"] += 1 if a_ok else 0
        counts["b_right"] += 1 if b_ok else 0
        if a is not None and b is not None and a == b:
            counts["agreed"] += 1
            if not a_ok:
                counts["agreed_wrong"] += 1
            verdict = "agreed_right" if a_ok else "agreed_wrong"
        elif a is not None and b is not None:
            counts["disagree"] += 1
            verdict = "disagree"
        else:
            verdict = "one_reader_missing"
        per_cell.append({"adm_no": adm, "component": comp, "label": a_labels.get(comp, comp),
                         "truth": value, "a": a, "b": b, "verdict": verdict})

    unverified = [{"adm_no": adm, "component": comp} for (adm, comp) in
                  (set(a_cells) | set(b_cells)) - set(truth)]
    counts["unverified"] = len(unverified)
    n = max(1, counts["verified"] - counts["unreadable_truth"])
    report = {
        "truth_file": os.path.basename(args.truth),
        "readers": {"a": os.path.basename(args.a), "b": os.path.basename(args.b)},
        "counts": counts,
        "a_accuracy": round(counts["a_right"] / n, 4),
        "b_accuracy": round(counts["b_right"] / n, 4),
        "agreement_rate": round(counts["agreed"] / n, 4),
        "common_mode_errors": counts["agreed_wrong"],
        "cells": per_cell,
        "unverified_cells": unverified,
        "note": "Only hand-verified cells are scored. Unverified cells are listed, never counted as correct."
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    json.dump(report, open(args.out, "w"), indent=1)
    print(json.dumps({k: report[k] for k in ("counts", "a_accuracy", "b_accuracy",
                                             "agreement_rate", "common_mode_errors")}, indent=1))
    return 0


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("template")
    t.add_argument("--from", dest="from_path")
    t.add_argument("--rows", type=int, default=14)
    t.add_argument("--components", type=int, default=6)
    t.add_argument("--out", required=True)
    s = sub.add_parser("score")
    s.add_argument("--truth", required=True)
    s.add_argument("--a", required=True)
    s.add_argument("--b", required=True)
    s.add_argument("--out", required=True)
    args = ap.parse_args()
    return cmd_template(args) if args.cmd == "template" else cmd_score(args)


if __name__ == "__main__":
    sys.exit(main())
