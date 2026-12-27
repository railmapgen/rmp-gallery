#!/usr/bin/env bash
set -euo pipefail

# Host dependencies (install manually on the worker host before running fantasy-worker.ts):
#   - Firefox and geckodriver on PATH
#   - Fallback font packages:
#     sudo apt-get update
#     sudo apt-get install -y --no-install-recommends \
#       fonts-noto-cjk \
#       fonts-noto-core \
#       fonts-noto-color-emoji \
#       fonts-babelstone-han \
#       fonts-unifont

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

RESVG_VERSION="v0.50.0"
RESVG_ARCHIVE="resvg-linux-x86_64.tar.gz"
curl -fsSL -o "$RESVG_ARCHIVE" "https://github.com/linebender/resvg/releases/download/${RESVG_VERSION}/${RESVG_ARCHIVE}"
tar -xzf "$RESVG_ARCHIVE"
rm -f "$RESVG_ARCHIVE"
chmod +x resvg

# Match the 6-tier fallback directory layout in .github/workflows/issuebot.yml so resvg
# prefers clean Regular sans-serif faces before Serif, Emoji, Bold/Italic, or Unifont.
rm -rf fonts
mkdir -p \
  fonts/01-primary \
  fonts/02-noto-sans-scripts \
  fonts/03-noto-other-regular \
  fonts/04-emoji \
  fonts/05-rmp-and-styles \
  fonts/06-last-resort

find /usr/share/fonts -type f \( \
  -name "NotoSansCJK-Regular.ttc" \
  -o -name "NotoSans-Regular.ttf" \
\) -exec cp {} fonts/01-primary/ \;

find /usr/share/fonts -type f -name "NotoSans*-Regular.ttf" \
  ! -name "NotoSans-Regular.ttf" \
  ! -name "*Display*" ! -name "*Mono*" ! -name "*Condensed*" \
  -exec cp {} fonts/02-noto-sans-scripts/ \;

find /usr/share/fonts -type f \( \
  -name "NotoSerif*-Regular.ttf" \
  -o -name "NotoSerifCJK-Regular.ttc" \
  -o -name "NotoMusic-Regular.ttf" \
  -o -name "NotoSansMono-Regular.ttf" \
  -o -name "NotoNaskh*-Regular.ttf" \
  -o -name "NotoKufi*-Regular.ttf" \
  -o -name "NotoTraditionalNushu-Regular.ttf" \
\) ! -name "*Display*" ! -name "*Nastaliq*" ! -name "*Slanted*" \
  -exec cp {} fonts/03-noto-other-regular/ \;

find /usr/share/fonts -type f -name "NotoColorEmoji.ttf" \
  -exec cp {} fonts/04-emoji/ \;

cp -r ../../rmp/public/fonts/* fonts/05-rmp-and-styles/
cp ../../railmapgen.github.io/tauri/fonts/*.ttf fonts/05-rmp-and-styles/

find /usr/share/fonts -type f \( \
  -name "NotoSansCJK-Bold.ttc" \
  -o -name "NotoSerifCJK-Bold.ttc" \
  -o -name "NotoSans*-Bold.ttf" \
  -o -name "NotoSans*-Italic.ttf" \
  -o -name "NotoSans*-BoldItalic.ttf" \
  -o -name "NotoSerif*-Bold.ttf" \
  -o -name "NotoSerif*-Italic.ttf" \
  -o -name "NotoSerif*-BoldItalic.ttf" \
\) ! -name "*Display*" ! -name "*Condensed*" ! -name "*Nastaliq*" ! -name "*Slanted*" \
  -exec cp {} fonts/05-rmp-and-styles/ \;

find /usr/share/fonts -type f \( \
  -name "BabelStoneHan*.ttf" \
  -o -name "unifont.otf" \
  -o -name "unifont_upper.otf" \
  -o -name "unifont_jp.otf" \
\) -exec cp {} fonts/06-last-resort/ \;

echo "Setup complete. Font counts per tier:"
for dir in fonts/*; do
  echo "  $dir: $(find "$dir" -maxdepth 1 -type f | wc -l) files"
done
