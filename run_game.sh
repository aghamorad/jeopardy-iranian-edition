#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

export SWIFT_MODULECACHE_PATH="${SWIFT_MODULECACHE_PATH:-$PROJECT_DIR/.build/ModuleCache}"
export CLANG_MODULE_CACHE_PATH="${CLANG_MODULE_CACHE_PATH:-$PROJECT_DIR/.build/ClangModuleCache}"
mkdir -p "$SWIFT_MODULECACHE_PATH" "$CLANG_MODULE_CACHE_PATH"

mkdir -p "$PROJECT_DIR/dist"
OUT="$(mktemp -d "$PROJECT_DIR/dist/local-run.XXXXXXXX")"
GENIUS_OUTPUT_DIR="$OUT" "$PROJECT_DIR/build_release.sh"
echo "Opening the verified local build; other sessions remain untouched."
open "$OUT/Genius Iranian Edition.app" --args "$@"
