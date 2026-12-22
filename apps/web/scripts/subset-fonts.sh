#!/bin/sh
# Writes the parts of Geist that English pages use to src/app/fonts/, so a
# visit downloads about a third of the bytes. The outlines, weights, kerning and
# ligatures are the originals. src/app/fonts.ts serves the full files for any
# other character. macOS draws 1x text differently if the glyph and font names
# are dropped, so they stay. Their licence is OFL.txt beside them. Run after updating the geist package; needs uv.
set -eu
cd "$(dirname "$0")/.."
# Keep in step with the full faces' unicode-range in src/app/fonts.ts.
ranges="U+0000-00FF,U+2010-2027,U+2030-203A,U+20AC,U+2122,U+2190-2193,U+2212,U+2713"
for font in geist-sans/Geist geist-mono/GeistMono; do
  uvx --from "fonttools[woff]==4.60.1" pyftsubset "node_modules/geist/dist/fonts/$font-Variable.woff2" \
    --unicodes="$ranges" --layout-features+=tnum --flavor=woff2 \
    --glyph-names --name-IDs="*" --name-languages="*" --notdef-outline \
    --output-file="src/app/fonts/$(basename "$font")-Latin.woff2"
done
