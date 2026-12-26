#!/bin/bash
# Assemble the static site the confirm screen needs, then deploy it.
# The app is ES modules over the repo tree, so every directory it imports from
# has to be there: app, src, replica, extension, and the truth and sheet files.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/deploy/public"
rm -rf "$OUT"
mkdir -p "$OUT/eval"
cp -r "$ROOT/app" "$ROOT/src" "$ROOT/replica" "$ROOT/extension" "$OUT/"
cp -r "$ROOT/eval/truth" "$ROOT/eval/sheets" "$OUT/eval/"
rm -f "$OUT"/app/*.png
cat > "$OUT/index.html" <<'HTML'
<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MarksLens</title>
<meta http-equiv="refresh" content="0; url=app/">
<style>body{font-family:system-ui,sans-serif;margin:40px;color:#0b2e4f}a{color:#0b2e4f}</style>
</head><body>
<p>Opening the confirm screen… <a href="app/">MarksLens confirm screen</a></p>
<p style="color:#6b7c90;font-size:14px">Synthetic data only. The readers in this public build are stubs; no model keys are in the page.</p>
</body></html>
HTML
echo "built $OUT"
