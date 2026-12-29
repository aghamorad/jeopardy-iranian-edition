#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
STAGE=$(mktemp -d)
trap 'rm -rf -- "$STAGE"' EXIT
B="$STAGE/Probe.app/Contents"
mkdir -p "$B/MacOS" "$B/Resources/Web"
cat > "$B/Info.plist" <<'PLIST'
<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>Probe</string><key>CFBundleIdentifier</key><string>net.example.GeniusBridgeQA</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>
PLIST
for id in index other; do
  printf '<html><body><script>window.onload=()=>window.webkit.messageHandlers.qa.postMessage("%s")</script></body></html>' "$id" > "$B/Resources/Web/$id.html"
done
xcrun swiftc -warnings-as-errors App/ShowWebView.swift TestsRelease/BridgeChecks.swift -o "$B/MacOS/Probe"
codesign -fs - "$STAGE/Probe.app" >/dev/null
"$B/MacOS/Probe"
