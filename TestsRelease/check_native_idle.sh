#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
STAGE=$(mktemp -d /private/tmp/genius-silent-idle.XXXXXX)
trap 'rm -rf -- "$STAGE"' EXIT
B="$STAGE/Probe.app/Contents"
mkdir -p "$B/MacOS" "$B/Resources/Web"
cat > "$B/Info.plist" <<'PLIST'
<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>Probe</string><key>CFBundleIdentifier</key><string>net.example.GeniusIdleQA</string><key>CFBundlePackageType</key><string>APPL</string><key>LSBackgroundOnly</key><true/></dict></plist>
PLIST
printf '%s\n' "<!doctype html><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; media-src 'none'\"><title>GENIUS-SILENT-QA</title><p>Fixture</p>" > "$B/Resources/Web/index.html"
xcrun swiftc -O -warnings-as-errors App/ShowWebView.swift TestsRelease/NativeIdleChecks.swift -o "$B/MacOS/Probe"
codesign -fs - "$STAGE/Probe.app" >/dev/null
"$B/MacOS/Probe"
