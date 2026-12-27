#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

# The build's version is not decided here. It is declared once in `Web/update.js`
# — the file the boot-time update check compares against — and read back out, so
# a bundle cannot end up advertising a number the check inside it disagrees with.
# No source mutations when packaging.
VERSION="$("$PROJECT_DIR/Tools/show_version.sh")"
BUILD="$("$PROJECT_DIR/Tools/show_version.sh" --build)"

export SWIFT_MODULECACHE_PATH="${SWIFT_MODULECACHE_PATH:-$PROJECT_DIR/.build/ModuleCache}"
export CLANG_MODULE_CACHE_PATH="${CLANG_MODULE_CACHE_PATH:-$PROJECT_DIR/.build/ClangModuleCache}"
mkdir -p "$SWIFT_MODULECACHE_PATH" "$CLANG_MODULE_CACHE_PATH"

OUT="${GENIUS_OUTPUT_DIR:-$PROJECT_DIR/dist}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
FINAL="$OUT/Genius Iranian Edition Silent Preview.app"
[[ ! -e "$FINAL" && ! -L "$FINAL" ]] || { echo "Output already exists; choose an empty GENIUS_OUTPUT_DIR." >&2; exit 1; }
python3 Tools/check_silent.py
python3 Tools/ship_guard.py check
TMP_STAGE="$(mktemp -d "$OUT/.genius-build.XXXXXXXX")"
trap 'rm -rf -- "$TMP_STAGE"' EXIT

UNIVERSAL=0
case "${1:-}" in
  "")           ;;
  --universal)  UNIVERSAL=1 ;;
  *)            echo "usage: $0 [--universal]" >&2; exit 2 ;;
esac

# Each arch gets its own scratch path, because a single build directory can only
# hold one architecture's object files.
# `--show-bin-path` mixes build chatter onto stdout with the path itself, and the
# chatter is not reliably first — so take the one line that is an absolute path.
# The two scratch layouts also differ (`out/Products/Release` under a triple, flat
# otherwise), which is why this is asked rather than guessed.
build_arch() {
  swift build -c release --disable-sandbox --product JeopardyApp \
    --scratch-path "$PROJECT_DIR/.build/$1" --triple "$2" >&2
  swift build --disable-sandbox -c release \
    --scratch-path "$PROJECT_DIR/.build/$1" --triple "$2" --show-bin-path 2>/dev/null \
    | grep -E '^/' | tail -n 1
}

echo "Compiling the show shell in Release mode..."
if [[ "$UNIVERSAL" -eq 1 ]]; then
  echo "  • arm64"
  ARM_BIN="$(build_arch arm64 arm64-apple-macosx14.0)/JeopardyApp"
  echo "  • x86_64"
  X86_BIN="$(build_arch x86_64 x86_64-apple-macosx14.0)/JeopardyApp"

  for bin in "$ARM_BIN" "$X86_BIN"; do
    [[ -x "$bin" ]] || { echo "No executable at $bin" >&2; exit 1; }
  done

  BIN_DIR="$PROJECT_DIR/.build/universal"
  mkdir -p "$BIN_DIR"
  lipo -create "$ARM_BIN" "$X86_BIN" -output "$BIN_DIR/JeopardyApp"
  echo "  • lipo: $(lipo -archs "$BIN_DIR/JeopardyApp")"
else
  swift build -c release --disable-sandbox --product JeopardyApp
  BIN_DIR="$(swift build --disable-sandbox -c release --show-bin-path 2>/dev/null \
    | grep -E '^/' | tail -n 1)"
fi

if [[ ! -x "$BIN_DIR/JeopardyApp" ]]; then
  echo "Release compilation did not produce executable at $BIN_DIR/JeopardyApp" >&2
  exit 1
fi

# The show is the web build, so refuse to ship a bundle without it. A shell that
# opens onto nothing is worse than a failed build.
[[ -f "$PROJECT_DIR/Web/index.html" ]] || { echo "Web/index.html is missing" >&2; exit 1; }
[[ -f "$PROJECT_DIR/Web/data/clues.js" ]] || { echo "Web/data/clues.js is missing" >&2; exit 1; }
# Both banks and the localisation table ship inside the bundle's Web tree. A build
# that carried only the English bank would silently drop the Persian edition.
[[ -f "$PROJECT_DIR/Web/data/clues_fa.js" ]] || { echo "Web/data/clues_fa.js is missing" >&2; exit 1; }
[[ -f "$PROJECT_DIR/Web/i18n.js" ]] || { echo "Web/i18n.js is missing" >&2; exit 1; }

APP_BUNDLE="$TMP_STAGE/Genius Iranian Edition Silent Preview.app"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"

cp "$BIN_DIR/JeopardyApp" "$APP_BUNDLE/Contents/MacOS/JeopardyApp"
# Swift's release debug map may contain the build machine's absolute paths.
# Remove debugging symbols from the isolated copy before its final local signature.
xcrun strip -S "$APP_BUNDLE/Contents/MacOS/JeopardyApp"
python3 - "$APP_BUNDLE/Contents/MacOS/JeopardyApp" <<'PYVERIFY'
import re,sys
if re.search(rb'/(?:Users|Volumes)/', open(sys.argv[1],'rb').read()):
    raise SystemExit('Build-machine path remains in the packaged executable')
PYVERIFY
chmod +x "$APP_BUNDLE/Contents/MacOS/JeopardyApp"

printf "APPL????" > "$APP_BUNDLE/Contents/PkgInfo"

# The game, whole. `ShowSource` looks for `Web/index.html` in the bundle and
# hands the directory to a webview with read access to exactly that folder —
# so this tree is the app's entire content, and it is copied unmodified.
python3 Tools/ship_guard.py stage "$APP_BUNDLE/Contents/Resources/Web"

cp "$PROJECT_DIR/App/Resources/AppIcon.icns" "$APP_BUNDLE/Contents/Resources/AppIcon.icns"

# Unquoted on purpose: `$VERSION` and `$BUILD` come from `Web/update.js` above.
# Nothing else in this plist is a shell expansion.
cat > "$APP_BUNDLE/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key><string>en</string>
    <key>CFBundleExecutable</key><string>JeopardyApp</string>
    <key>CFBundleIconFile</key><string>AppIcon.icns</string>
    <key>CFBundleIdentifier</key><string>com.morad.jeopardy-iranian-edition.silent-preview</string>
    <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
    <key>CFBundleName</key><string>Genius! Iranian Edition (Silent Preview)</string>
    <key>CFBundleDisplayName</key><string>Genius! Iranian Edition (Silent Preview)</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleSignature</key><string>????</string>
    <key>CFBundleShortVersionString</key><string>$VERSION</string>
    <key>CFBundleSupportedPlatforms</key>
    <array>
        <string>MacOSX</string>
    </array>
    <key>CFBundleVersion</key><string>$BUILD</string>
    <key>LSMinimumSystemVersion</key><string>14.0</string>
    <key>LSApplicationCategoryType</key><string>public.app-category.games</string>
    <key>NSHighResolutionCapable</key><true/>
    <key>NSPrincipalClass</key><string>NSApplication</string>
</dict>
</plist>
PLIST

plutil -lint "$APP_BUNDLE/Contents/Info.plist"

codesign --force --deep --sign - "$APP_BUNDLE"
codesign --verify --deep --strict "$APP_BUNDLE"
python3 Tools/ship_guard.py compare "$APP_BUNDLE/Contents/Resources/Web"
python3 Tools/ship_guard.py publish "$APP_BUNDLE" "$FINAL"
echo "Verified ad-hoc local build (not notarized): $FINAL"
