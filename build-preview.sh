#!/usr/bin/env bash
# Regenerates preview/ from the Apps Script sources:
#   apps-script/Stylesheet.html -> preview/app.css
#   apps-script/JavaScript.html -> preview/app.js
#   apps-script/Index.html      -> preview/index.html (include lines rewritten)
#
# preview/mock.js is hand-maintained and is never written by this script.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$ROOT/apps-script"
OUT="$ROOT/preview"

mkdir -p "$OUT"

cp "$SRC/Stylesheet.html" "$OUT/app.css"
cp "$SRC/JavaScript.html" "$OUT/app.js"

node - "$SRC/Index.html" "$OUT/index.html" <<'NODE'
const fs = require('fs');
const [source, target] = process.argv.slice(2);
let html = fs.readFileSync(source, 'utf8');

const stylesheetInclude = /<style>\s*<\?!=\s*include\('Stylesheet'\);?\s*\?>\s*<\/style>/;
const scriptInclude = /<script>\s*<\?!=\s*include\('JavaScript'\);?\s*\?>\s*<\/script>/;

if (!stylesheetInclude.test(html)) throw new Error('Index.html: Stylesheet include line not found');
if (!scriptInclude.test(html)) throw new Error('Index.html: JavaScript include line not found');

html = html
  .replace(stylesheetInclude, '<link rel="stylesheet" href="app.css">')
  .replace(scriptInclude, '<script src="mock.js"></script>\n  <script src="app.js"></script>');

fs.writeFileSync(target, html);
NODE

if grep -q '<?!=' "$OUT/index.html"; then
  echo "build-preview: preview/index.html still contains Apps Script scriptlets" >&2
  exit 1
fi

echo "preview/ regenerated: index.html, app.css, app.js"
