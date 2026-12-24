"""Generate synthetic marks sheets in the paper layout, with ground truth.

Layout, per the real sheet described by the user on 24 Dec 2026:
  header block: session, subject, section, teacher name
  columns: S.No | ADM. NO. | NAME OF STUDENTS | <N component columns out of max> | Total FA | Written Test | Total

Handwriting is simulated: the font is a normal sans face, jittered and rotated per
cell, in pencil grey or pen blue. That is a limitation, recorded in BUILD-LOG.md and
in docs/06-benchmark.md: it makes the benchmark a lower bound on difficulty.

No real student data. Names are generated from first/last pools.
"""
import json, os, random, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHEETS = os.path.join(ROOT, "eval", "sheets")
TRUTH = os.path.join(ROOT, "eval", "truth")
os.makedirs(SHEETS, exist_ok=True)
os.makedirs(TRUTH, exist_ok=True)

FIRST = ["Aarav", "Ritika", "Mohd.", "Sneha", "Kabir", "Ananya", "Ishaan", "Priya",
         "Rohan", "Tanvi", "Vihaan", "Meera", "Aditya", "Kavya", "Zoya", "Arjun",
         "Nisha", "Faiz", "Diya", "Om", "Sara", "Yash", "Riya", "Dev"]
LAST = ["Sharma", "Singh", "Khan", "Patel", "Mehta", "Nair", "Iyer", "Gupta",
        "Reddy", "Bose", "Joshi", "Verma", "Sethi", "Rao", "Desai"]

COMPONENTS_6 = [
    ("conceptual_understanding", "Conceptual Understanding"),
    ("spatial_relationships", "Spatial Relationships"),
    ("unit_conversion", "Unit Conversion"),
    ("procedural_ability", "Procedural Ability"),
    ("problem_solving", "Problem Solving"),
    ("mathematical_sensibility", "Mathematical Sensibility"),
]
COMPONENTS_2 = [("reading", "Reading"), ("writing", "Writing")]
COMPONENTS_9 = [
    ("conceptual_understanding", "Conceptual Understanding"),
    ("spatial_relationships", "Spatial Relationships"),
    ("unit_conversion", "Unit Conversion"),
    ("procedural_ability", "Procedural Ability"),
    ("problem_solving", "Problem Solving"),
    ("mathematical_sensibility", "Mathematical Sensibility"),
    ("notebook", "Notebook"),
    ("portfolio", "Portfolio"),
    ("lab_work", "Lab Work"),
]

FONT_DIR = "/usr/share/fonts/truetype/dejavu"
FONT_BOLD = os.path.join(FONT_DIR, "DejaVuSans-Bold.ttf")
FONT_REG = os.path.join(FONT_DIR, "DejaVuSans.ttf")


def font(size, bold=False):
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, size)


def draw_text_ink(page, xy, text, size, ink, rng, bold=False):
    """Draw text with jitter and a small rotation, as casual handwriting."""
    f = font(size, bold)
    tmp = Image.new("RGBA", (max(10, len(text) * size + 40), size + 24), (0, 0, 0, 0))
    d = ImageDraw.Draw(tmp)
    d.text((10, 4), text, font=f, fill=ink)
    tmp = tmp.rotate(rng.uniform(-4.5, 4.5), expand=True, resample=Image.BICUBIC)
    page.paste(tmp, (int(xy[0] + rng.uniform(-1.6, 1.6)), int(xy[1] + rng.uniform(-2.2, 2.2))), tmp)


def make_rows(rng, n, components, max_marks, style):
    rows = []
    used = set()
    adm_start = rng.choice([2200, 2240, 2300])
    for i in range(n):
        while True:
            first = rng.choice(FIRST)
            last = rng.choice(LAST)
            name = f"{first} {last}"
            if name not in used:
                used.add(name)
                break
        adm = str(adm_start + i * 3 + rng.randint(0, 2))
        marks, absent, blank, crossed = {}, [], [], {}
        for key, _ in components:
            r = rng.random()
            if r < 0.06:
                absent.append(key)
                marks[key] = None
            elif r < 0.10:
                blank.append(key)
                marks[key] = None
            else:
                if max_marks == 100:
                    val = rng.randint(24, 96)
                else:
                    val = rng.randint(1, max_marks) if rng.random() > 0.12 else max_marks
                marks[key] = val
                if rng.random() < 0.10:
                    crossed[key] = rng.randint(0, max_marks)
        rows.append({"serial": i + 1, "admNo": adm, "name": name, "marks": marks,
                     "absent": absent, "blank": blank, "crossedOut": crossed})
    # the same-first-name pair, inserted where the variant asks for it
    if style.get("same_first_name"):
        idx = rng.randrange(1, max(2, n - 2))
        base = rows[idx]
        rows[idx]["name"] = "Ritika Singh"
        rows[idx]["admNo"] = "2290"
        rows[idx + 1]["name"] = "Ritika Sharma"
        rows[idx + 1]["admNo"] = "2293"
        # one of them written short
        rows[idx + 1]["name_written"] = "Ritika S."
    # a leaver: a row on the sheet with an admission number the roster will not hold
    if style.get("leaver"):
        rows[-1]["admNo"] = "9911"
        rows[-1]["name"] = "Sneha K."
    return rows


def render(sheet, path):
    comps = sheet["components"]
    max_marks = sheet["maxMarks"]
    rows = sheet["rows"]
    style = sheet["style"]
    rng = random.Random(sheet["seed"])

    W = 1240 + 92 * max(0, len(comps) - 6)
    H = 260 + 52 * (len(rows) + 2)
    page = Image.new("RGB", (W, H), (253, 252, 249))
    d = ImageDraw.Draw(page)

    ink = (28, 42, 96) if style["ink"] == "pen" else (74, 74, 78)

    # header block
    d.text((54, 40), "ST. XAVIER'S HIGH SCHOOL", font=font(26, True), fill=(40, 40, 40))
    d.text((54, 76), "FA-2 MARKS LIST", font=font(20, True), fill=(60, 60, 60))
    draw_text_ink(page, (54, 112), f"Session: {sheet['header']['session']}", 18, ink, rng)
    draw_text_ink(page, (330, 112), f"Subject: {sheet['header']['subject']}", 18, ink, rng)
    draw_text_ink(page, (610, 112), f"Section: {sheet['header']['section']}", 18, ink, rng)
    draw_text_ink(page, (860, 112), f"Teacher: {sheet['header']['teacher']}", 18, ink, rng)

    # table geometry
    x0, y0 = 46, 160
    col_s, col_adm, col_name = 58, 96, 300
    comp_w = 92
    tail_w = 96
    headers = ["S.No", "ADM. NO.", "NAME OF STUDENTS"] + [c["label"] for c in comps] + ["Total FA", "Written Test", "Total"]
    xs = [x0]
    for w in [col_s, col_adm, col_name] + [comp_w] * len(comps) + [tail_w] * 3:
        xs.append(xs[-1] + w)
    row_h = 52
    bottom = y0 + row_h * (len(rows) + 1)

    # grid
    d.rectangle([x0, y0, xs[-1], bottom], outline=(70, 70, 70), width=2)
    for x in xs[1:-1]:
        d.line([x, y0, x, bottom], fill=(90, 90, 90), width=1)
    for i in range(1, len(rows) + 1):
        y = y0 + row_h * i
        d.line([x0, y, xs[-1], y], fill=(90, 90, 90), width=1)
    # header row: shrink text to fit
    for i, h in enumerate(headers):
        size = 11 if len(comps) > 6 else 12
        f = font(size, True)
        avail = xs[i + 1] - xs[i] - 8
        words = h.split()
        lines, cur = [], ""
        for w in words:
            trial = (cur + " " + w).strip()
            if d.textlength(trial, font=f) <= avail or not cur:
                cur = trial
            else:
                lines.append(cur)
                cur = w
        if cur:
            lines.append(cur)
        lines = lines[:3]
        ty = y0 + 6
        for ln in lines:
            tw = d.textlength(ln, font=f)
            d.text((xs[i] + max(2, (xs[i + 1] - xs[i] - tw) / 2), ty), ln, font=f, fill=(45, 45, 45))
            ty += size + 2

    # rows
    for r_i, row in enumerate(rows):
        y = y0 + row_h * (r_i + 1)
        d.text((xs[0] + 18, y + 14), str(row["serial"]), font=font(16), fill=(60, 60, 60))
        draw_text_ink(page, (xs[1] + 8, y + 12), row["admNo"], 16, ink, rng)
        written = row.get("name_written", row["name"])
        draw_text_ink(page, (xs[2] + 8, y + 12), written, 15, ink, rng)
        for c_i, comp in enumerate(comps):
            key = comp["key"]
            cx = xs[3 + c_i] + comp_w / 2 - 6
            val = row["marks"].get(key)
            if key in row["absent"]:
                draw_text_ink(page, (cx - 4, y + 12), "-", 18, ink, rng)
            elif val is None:
                pass  # blank cell
            else:
                if key in row["crossedOut"]:
                    old = row["crossedOut"][key]
                    draw_text_ink(page, (cx - 12, y + 12), str(old), 17, ink, rng)
                    d.line([cx - 16, y + 30, cx + 6, y + 18], fill=(150, 30, 30), width=2)
                    draw_text_ink(page, (cx + 6, y + 10), str(val), 17, ink, rng)
                else:
                    draw_text_ink(page, (cx - 4, y + 12), str(val), 17, ink, rng)
        # totals: printed, sometimes wrong on purpose
        printed = row["printedTotals"]
        draw_text_ink(page, (xs[-4] + 22, y + 12), str(printed["totalFA"]), 16, ink, rng)
        draw_text_ink(page, (xs[-3] + 22, y + 12), str(printed["writtenTest"]), 16, ink, rng)
        draw_text_ink(page, (xs[-2] + 22, y + 12), str(printed["total"]), 16, ink, rng)

    # a pencil sheet looks lighter and grainier
    if style["ink"] == "pencil":
        page = page.point(lambda v: min(255, int(v * 1.06 + 6)))
    if style.get("blur"):
        page = page.filter(ImageFilter.GaussianBlur(0.6))
    if style.get("tilt"):
        page = page.rotate(style["tilt"], expand=True, fillcolor=(253, 252, 249), resample=Image.BICUBIC)
    page.save(path, "PNG")
    return page.size


def build(sheet_id, seed, n_rows, comps, max_marks, ink, subject, section,
          style_extra=None, wrong_totals=0):
    rng = random.Random(seed)
    style = {"ink": ink}
    style.update(style_extra or {})
    rows = make_rows(rng, n_rows, comps, max_marks, style)
    if style.get("flat_column"):
        for row in rows:
            key = style["flat_column"]
            row["marks"][key] = style.get("flat_value", 4)
            if key in row["absent"]:
                row["absent"].remove(key)
            if key in row["blank"]:
                row["blank"].remove(key)
    written_test_max = 20
    for row in rows:
        vals = [row["marks"][k] for k, _ in comps if row["marks"].get(k) is not None]
        total_fa = sum(vals)
        wt = rng.randint(6, written_test_max) if rng.random() > 0.08 else None
        row["printedTotals"] = {"totalFA": total_fa, "writtenTest": wt,
                                "total": (total_fa + (wt or 0))}
        row["totalFA_true"] = total_fa
    # a few rows whose printed total disagrees with the components
    for i in range(wrong_totals):
        r = rows[rng.randrange(len(rows))]
        if r["printedTotals"]["totalFA"]:
            r["printedTotals"]["totalFA"] += rng.choice([1, -1, 2])
            r["printedTotals"]["total"] = r["printedTotals"]["totalFA"] + (r["printedTotals"]["writtenTest"] or 0)
    sheet = {
        "sheetId": sheet_id,
        "seed": seed,
        "header": {"session": "2026-27", "subject": subject, "section": section,
                   "teacher": rng.choice(["R. Kulkarni", "S. Menon", "A. Bhatt"])},
        "components": [{"key": k, "label": lab, "max": max_marks} for k, lab in comps],
        "maxMarks": max_marks,
        "rows": rows,
        "style": style,
    }
    path = os.path.join(SHEETS, sheet_id + ".png")
    sheet["image"] = os.path.relpath(path, ROOT)
    render(sheet, path)
    with open(os.path.join(TRUTH, sheet_id + ".json"), "w") as f:
        json.dump(sheet, f, indent=1)
    return sheet


def main():
    made = []
    made.append(build("sheet-01", 11, 14, COMPONENTS_6, 5, "pen", "Mathematics", "8-B"))
    made.append(build("sheet-02", 12, 16, COMPONENTS_6, 5, "pencil", "Mathematics", "8-B",
                      {"blur": True, "tilt": 0.6}))
    made.append(build("sheet-03", 13, 12, COMPONENTS_6, 5, "pen", "Mathematics", "8-A",
                      {"tilt": -0.4}, wrong_totals=2))
    made.append(build("sheet-04", 14, 15, COMPONENTS_6, 5, "pen", "Mathematics", "8-C",
                      {"same_first_name": True, "leaver": True}))
    made.append(build("sheet-05", 15, 12, COMPONENTS_2, 5, "pen", "English", "7-A"))
    made.append(build("sheet-06", 16, 11, COMPONENTS_9, 5, "pen", "Science", "9-A"))
    made.append(build("sheet-07", 17, 13, COMPONENTS_6, 100, "pencil", "Mathematics", "10-A",
                      {"blur": True}))
    made.append(build("sheet-08", 18, 14, COMPONENTS_6, 5, "pen", "Mathematics", "8-B",
                      {"tilt": 0.8}))
    made.append(build("sheet-09", 19, 13, COMPONENTS_2, 5, "pencil", "English", "7-B"))
    made.append(build("sheet-10", 20, 12, COMPONENTS_9, 5, "pen", "Science", "9-B",
                      {"tilt": -0.7}))
    made.append(build("sheet-11", 21, 15, COMPONENTS_6, 5, "pen", "Mathematics", "8-A",
                      {"same_first_name": True}))
    made.append(build("sheet-12", 22, 14, COMPONENTS_6, 5, "pencil", "Mathematics", "8-C",
                      {"blur": True, "tilt": 0.5}, wrong_totals=1))
    made.append(build("sheet-13", 23, 13, COMPONENTS_6, 5, "pen", "Mathematics", "8-A",
                      {"flat_column": "unit_conversion", "flat_value": 4}))
    print(f"generated {len(made)} sheets")
    for s in made:
        print(" ", s["sheetId"], s["header"]["subject"], s["header"]["section"],
              len(s["components"]), "components, max", s["maxMarks"],
              len(s["rows"]), "rows", s["style"])


if __name__ == "__main__":
    main()
