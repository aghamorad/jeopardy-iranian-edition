#!/usr/bin/env bash
# Public runtime gate, separate from owner-held archive/provenance verification.
set -euo pipefail
cd "$(dirname "$0")"
export PYTHONDONTWRITEBYTECODE=1
python3 -B Tools/check_release_projection.py
python3 -B Tools/ship_guard.py check
python3 -B Tools/build_boot_assets.py --check
node Tools/check_web.js
node --test --test-concurrency=1 TestsRelease/reconcile_wave2.test.cjs TestsRelease/updater.test.cjs Tools/test_game_fairness.js
(cd Tools && python3 -B -m unittest test_render_privacy.PlayProjection.test_synthetic_archive_only_fields_omitted)
(cd TestsRelease && python3 -B -m unittest ship_guard_test)
