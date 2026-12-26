#!/usr/bin/env python3
"""Prepare a photographed marks register for the readers.

A phone photo of a real register is not the same input as a generated sheet:
the page is skewed, the light is uneven, the photo has a phone's white balance
and often a hand or a desk edge in frame. This does the mechanical part before a
model ever sees it, and records exactly what it did so a result can be traced
back to the image that produced it.

Real school data never enters the repo. Outputs go to eval/real/, which is
gitignored, and the manifest records only the file names.

    python3 eval/photo-intake.py photo.jpg --out eval/real/sheet-a.png
"""
import argparse
import json
import os
import sys

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

MAX_EDGE = 1800
SKEW_RANGE = (-6.0, 6.0, 0.5)


def load_oriented(path):
    img = Image.open(path)
    img = ImageOps.exif_transpose(img)
    return img.convert("RGB")


def estimate_skew(gray):
    """Pick the small rotation whose row projection is sharpest.

    Text and ruled lines line up at the true angle, so the row sums have the
    highest variance there. Crude, but it is a few hundred milliseconds and it
    does not need OpenCV.
    """
    small = gray.copy()
    small.thumbnail((900, 900))
    lo, hi, step = SKEW_RANGE
    best = (0.0, -1.0)
    angle = lo
    while angle <= hi + 1e-9:
        rot = small.rotate(angle, resample=Image.BILINEAR, fillcolor=255)
        rows = np.asarray(rot, dtype=np.float64).sum(axis=1)
        var = float(rows.var())
        if var > best[1]:
            best = (angle, var)
        angle += step
    return best[0]


def trim_white(img, threshold=235, keep_border=0.02):
    """Crop the near-white border a phone photo leaves around the page."""
    gray = img.convert("L")
    w, h = gray.size
    px = gray.load()
    step = max(1, min(w, h) // 200)

    def row_dark(y):
        return sum(1 for x in range(0, w, step) if px[x, y] < threshold)

    def col_dark(x):
        return sum(1 for y in range(0, h, step) if px[x, y] < threshold)

    top = 0
    while top < h - 1 and row_dark(top) < 2:
        top += 1
    bottom = h - 1
    while bottom > top + 1 and row_dark(bottom) < 2:
        bottom -= 1
    left = 0
    while left < w - 1 and col_dark(left) < 2:
        left += 1
    right = w - 1
    while right > left + 1 and col_dark(right) < 2:
        right -= 1

    pad_x = int((right - left) * keep_border)
    pad_y = int((bottom - top) * keep_border)
    box = (max(0, left - pad_x), max(0, top - pad_y), min(w, right + pad_x), min(h, bottom + pad_y))
    if box[2] - box[0] < w * 0.3 or box[3] - box[1] < h * 0.3:
        return img, None
    return img.crop(box), box


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("photo")
    ap.add_argument("--out", required=True)
    ap.add_argument("--rotate", type=float, default=None,
                    help="use this angle instead of estimating one")
    ap.add_argument("--no-deskew", action="store_true")
    ap.add_argument("--no-trim", action="store_true")
    ap.add_argument("--max-edge", type=int, default=MAX_EDGE)
    args = ap.parse_args()

    steps = []
    img = load_oriented(args.photo)
    steps.append({"step": "exif_transpose", "size": list(img.size)})

    if not args.no_trim:
        img, box = trim_white(img)
        steps.append({"step": "trim_border", "box": list(box) if box else None})

    gray = img.convert("L")
    angle = 0.0
    if not args.no_deskew:
        angle = args.rotate if args.rotate is not None else estimate_skew(gray)
        if abs(angle) >= 0.25:
            img = img.rotate(angle, resample=Image.BICUBIC, fillcolor=(255, 255, 255), expand=True)
        steps.append({"step": "deskew", "degrees": round(angle, 2), "source": "manual" if args.rotate is not None else "estimated"})

    gray = ImageOps.autocontrast(img.convert("L"), cutoff=1)
    gray = ImageEnhance.Contrast(gray).enhance(1.35)
    gray = gray.filter(ImageFilter.UnsharpMask(radius=1.4, percent=120, threshold=3))
    steps.append({"step": "contrast", "autocontrast_cutoff": 1, "contrast": 1.35, "unsharp": [1.4, 120, 3]})

    w, h = gray.size
    if max(w, h) > args.max_edge:
        scale = args.max_edge / max(w, h)
        gray = gray.resize((int(w * scale), int(h * scale)), Image.LANCZOS)
        steps.append({"step": "resize", "scale": round(scale, 3)})

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    gray.save(args.out, "PNG", optimize=True)
    manifest = {
        "source": os.path.basename(args.photo),
        "prepared": args.out,
        "size": list(gray.size),
        "steps": steps
    }
    print(json.dumps(manifest, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
