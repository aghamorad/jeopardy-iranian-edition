# Genius! Iranian Edition · Silent Preview 1

This is the playable English/Persian quiz show, not a component demo. It includes the general edition (6,051 aligned questions in each language), three complete course editions (Iran in World Politics: 693, Qajars: 512, Pahlavis: 512 per language), selectable boards, wagers, scoring, Final, local players/bots, keyboard and controller controls, and the original stage artwork. Game-engine version: **2.1.2**. Distribution: **silent-preview.1**, not a replacement for the stable channel.

## Play without installing anything

1. Unzip the Web package. Keep the **entire folder** together.
2. Open **Web/index.html** in a browser. Choose English or فارسی, then a show, then enter the lobby and start a match. Local play needs no account or internet.
3. Sound, spoken lines and music are **not included**. This build cannot play or download them. It keeps visual clues, stage graphics, written feedback and the haptics control. Persian text uses the same preferred font names, from your own device, with system fallbacks. Appearance may vary. No font files are bundled.
4. To host a local browser game, use a dedicated origin or folder. For example, from this folder, run `python3 -m http.server 8765 --bind 127.0.0.1 --directory Web`, then open `http://127.0.0.1:8765/` on that computer. The worker stores the game under a separate cache name. Course art that you have not visited may not be cached yet; the extracted download already includes every image. Browser room creation/online controllers use a signaling service only when selected. The version card compares **stable**, not preview, releases on request.

## Mac

The separate macOS app has a different name and bundle ID so you can keep your existing copy. The staged universal build targets Apple silicon and Intel, macOS 14+. It carries an ad-hoc local code signature only, not a Developer ID signature, notarization or App Store build. If macOS warns about a downloaded executable, the browser edition runs without a native installation.

From a **Git checkout** with Xcode and Python 3, run `bash build_release.sh --universal`. Build output goes into `dist/`; it does not install or overwrite an existing app. An extracted GitHub source snapshot can run the web game directly. For building the Mac app from a snapshot, use a Git checkout instead: the packaging check needs Git's tracked-file inventory.

## Verification

- `node --test Tools/test_game_fairness.js TestsRelease/updater.test.cjs` and `python3 Tools/test_game_browser.py`: engine, sealed Final answers, scoring, controller state, updater and synthetic DOM tests.
- `python3 Tools/check_silent.py`: checks allowed web formats, exact art hashes, media/secret markers and the main-bank sizes.
- `node Tools/test_modal_navigation.mjs Web/index.html`: actual Chromium UI, bilingual controls and a synthetic scored clue. Specify an installed Chrome via `CHROME_BIN` if needed.
- `node Tools/test_silent_offline.mjs Web/index.html`: verifies a cold course board can be opened after the loopback HTTP server is stopped. No external service is contacted.
- `swiftc -parse-as-library Tools/test_modal_webkit.swift -o /tmp/genius-wk-check`, then `/tmp/genius-wk-check Web/index.html Tools/silent_fixture.js`: an ephemeral WKWebView checks both languages, modal navigation and scored fixture clues. An explicit test clock drives the offscreen view's read countdown.

Live multiplayer, real gamepads/phones, physical IME/VoiceOver and a real Intel machine were not tested. No material from private work logs, audio masters or historical build archives is included in this distribution. Existing archival source is not changed by it. The vendored PeerJS library retains its own [license](Web/vendor/PeerJS-LICENSE.txt); this preview makes no new license grant for other materials.
