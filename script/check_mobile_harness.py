#!/usr/bin/env python3
"""Genius! mobile UX & Apple/Google compliance guard (stdlib only)."""
from __future__ import annotations

import pathlib
import plistlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ERRORS: list[str] = []


def check(cond: bool, msg: str) -> None:
    if cond:
        print(f"PASS  {msg}")
    else:
        print(f"FAIL  {msg}")
        ERRORS.append(msg)


def main() -> int:
    css = (ROOT / "Web/styles.css").read_text(encoding="utf-8")
    check("Zero-Scroller Phone Viewport Lock" in css, "Web/styles.css includes zero-scroller phone viewport lock")
    side = (ROOT / "Web/sidestore/index.html").read_text(encoding="utf-8")
    check("viewport-fit=cover" in side, "Web/sidestore/index.html includes viewport-fit=cover")

    pm = ROOT / "iOS/JeopardyIOS/PrivacyInfo.xcprivacy"
    check(pm.is_file(), "iOS PrivacyInfo.xcprivacy exists")
    yml = (ROOT / "iOS/project.yml").read_text(encoding="utf-8")
    check("PrivacyInfo.xcprivacy" in yml, "iOS/project.yml bundles PrivacyInfo.xcprivacy")
    plist = plistlib.loads((ROOT / "iOS/JeopardyIOS/Info.plist").read_bytes())
    check(plist.get("ITSAppUsesNonExemptEncryption") is False, "iOS Info.plist sets ITSAppUsesNonExemptEncryption=false")

    gradle = (ROOT / "Android/app/build.gradle.kts").read_text(encoding="utf-8")
    m = re.search(r"targetSdk\s*=\s*(\d+)", gradle)
    if m and int(m.group(1)) < 36:
        print(f"WARN  Android targetSdk={m.group(1)} (bump to 36 when Android SDK 36 is installed for Google Play)")

    print(f"\nGenius! mobile harness: {len(ERRORS)} failure(s).")
    return 1 if ERRORS else 0


if __name__ == "__main__":
    raise SystemExit(main())
