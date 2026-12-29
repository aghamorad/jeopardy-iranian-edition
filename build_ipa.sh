#!/usr/bin/env bash
# Cut the iOS .ipa. Like build_release.sh, the web tree is the app's whole
# content, so this stages `Web/` into the bundle verbatim and refuses to ship a
# bundle whose Web tree has drifted from the source.
#
# The .ipa is UNSIGNED — there is no iOS development certificate on this
# machine, so CODE_SIGNING_ALLOWED=NO is not a shortcut, it is the only option.
# Anyone sideloading it has to sign it themselves (AltStore, Sideloadly, a
# personal team). Say so in the release notes.
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR/iOS"

export DEVELOPER_DIR="${DEVELOPER_DIR:-$(xcode-select -p)}"

# `project.yml` names these and XcodeGen fills them in below, so the version is
# still declared exactly once, in `Web/update.js`. Without these the substitutions
# come out empty and the .ipa ships with no version at all.
export SHOW_VERSION="$(../Tools/show_version.sh)"
export SHOW_BUILD="$(../Tools/show_version.sh --build)"

OUT="${GENIUS_OUTPUT_DIR:-$PROJECT_DIR/dist}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
FINAL="$OUT/Genius-Iranian-Edition-iOS.ipa"
[[ ! -e "$FINAL" && ! -L "$FINAL" ]] || { echo "Output already exists; choose an empty GENIUS_OUTPUT_DIR." >&2; exit 1; }
STAGE="$(mktemp -d "$OUT/.genius-ios.XXXXXXXX")"
trap 'rm -rf -- "$STAGE"' EXIT
mkdir -p "$STAGE/ipa/Payload" "$STAGE/source/iOS"
# XcodeGen writes an Info.plist and project, so generate only in a scratch copy.
for dir in App iOS; do
  git -C "$PROJECT_DIR" ls-files -z -- "$dir" | while IFS= read -r -d '' f; do
    mkdir -p "$STAGE/source/$(dirname "$f")"
    cp "$PROJECT_DIR/$f" "$STAGE/source/$f"
  done
done
python3 "$PROJECT_DIR/Tools/ship_guard.py" stage "$STAGE/source/Web"
cd "$STAGE/source/iOS"

echo "=== xcodegen ==="
xcodegen generate

echo "=== xcodebuild ==="
xcodebuild -project JeopardyIranianEdition.xcodeproj \
  -scheme JeopardyIOS -sdk iphoneos -configuration Release \
  -derivedDataPath "$STAGE/jdd" CODE_SIGNING_ALLOWED=NO \
  clean build 2>&1 | tail -6

APP="$(find "$STAGE/jdd/Build/Products/Release-iphoneos" -maxdepth 1 -name '*.app' | head -n 1)"
echo "=== app: $APP ==="
[[ -d "$APP" ]] || { echo "no .app produced" >&2; exit 1; }

ditto "$APP" "$STAGE/ipa/Payload/Genius.app"

echo "=== staged version ==="
INFO="$STAGE/ipa/Payload/Genius.app/Info.plist"
[[ "$(plutil -extract CFBundleShortVersionString raw -o - "$INFO")" == "$SHOW_VERSION" && "$(plutil -extract CFBundleVersion raw -o - "$INFO")" == "$SHOW_BUILD" && "$(plutil -extract CFBundleIdentifier raw -o - "$INFO")" == "com.morad.jeopardy" ]] || { echo "Wrong iOS bundle identity/version" >&2; exit 1; }

# A bundle that shipped a stale or truncated Web tree is the one failure mode
# worth blocking on, so diff it rather than trusting the copy step.
#
# It has to *block*, which is the part that was missing: the diff used to end in
# `|| true` to keep `set -e` quiet, and that also swallowed the drift it was
# written to catch — a bundle whose Web tree did not match the source printed the
# difference and shipped anyway. Collected into a variable instead, so the exit
# status is not the signal; the text is.
echo "=== Web tree parity ==="
python3 "$PROJECT_DIR/Tools/ship_guard.py" compare "$STAGE/ipa/Payload/Genius.app/Web"
cd "$STAGE/ipa"
zip -qry "$STAGE/Genius.ipa" Payload
unzip -tq "$STAGE/Genius.ipa"
python3 "$PROJECT_DIR/Tools/ship_guard.py" publish "$STAGE/Genius.ipa" "$FINAL"
echo "Unsigned IPA (must be signed for your device): $FINAL"
