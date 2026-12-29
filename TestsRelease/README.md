# Update and package checks

Run `node --test TestsRelease/*.test.cjs` and `python3 TestsRelease/ship_guard_test.py` from the checkout. The tests use fake responses and synthetic files, never a service, signing key or installed game.

Version checks are explicit. Native updates open the official release in the browser (on iOS: try SideStore, then the official release). These clients do **not** silently download or replace the game. A direct automatic installer needs a separately tested publisher-identity and recovery protocol before it returns. A browser refresh belongs only to the current registered game. It must not clear other apps' caches or restart an active match in another tab.

For a new local Mac build use `GENIUS_OUTPUT_DIR="$(mktemp -d)" ./build_release.sh --universal`. The output is ad hoc signed, not notarized. The build refuses existing destinations and unexpected Web files. Use the same environment variable to give `./build_ipa.sh` an empty output folder. XcodeGen, a compatible iOS SDK and a separate signing step are required. No publisher credentials are needed to run offline QA.

On a Mac run `TestsRelease/check_bridge.sh` for the real, hidden, nonpersistent WebKit fixture. It accepts a message from the bundled index, refuses a different document's navigation, and never opens a browser, installs an app, or uses actual player data.
