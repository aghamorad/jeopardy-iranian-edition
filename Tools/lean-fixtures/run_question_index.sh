#!/bin/zsh
set -euo pipefail
root=${0:A:h:h:h}
source_root=${1:-$root}
t=$(mktemp -d /private/tmp/genius-bank-fixture.XXXXXX)
trap 'rm -rf -- "$t"' EXIT
mkdir -p "$t/GameEngine/QuestionBank" "$t/GameEngine/Models" "$t/GameEngine/Localization" "$t/GameEngine/BoardBuilder" "$t/home" "$t/home/tmp"
# Only pure data/board sources; no actual bank or audio resources.
for f in Models/Clue.swift Models/Board.swift Models/GameConfiguration.swift QuestionBank/QuestionBank.swift Localization/PersianClueCopy.swift BoardBuilder/BoardBuilder.swift; do
 cp "$source_root/GameEngine/$f" "$t/GameEngine/$f"
done
cp "$root/Tools/lean-fixtures/QuestionIndex.swift" "$t/QuestionIndex.swift"
swiftc -O -warnings-as-errors "$t/GameEngine/Models/"*.swift "$t/GameEngine/QuestionBank/QuestionBank.swift" "$t/GameEngine/Localization/PersianClueCopy.swift" "$t/GameEngine/BoardBuilder/BoardBuilder.swift" "$t/QuestionIndex.swift" -o "$t/check"
cd "$t"; env -i HOME="$t/home" CFFIXED_USER_HOME="$t/home" TMPDIR="$t/home/tmp" PATH=/usr/bin:/bin GENIUS_FIXTURE_ROOT="$t" /usr/bin/sandbox-exec -p '(version 1)(allow default)(deny network*)(deny process-fork)' "$t/check"
