# Reusable Swift bank: avoid whole-bank scans for each category

The legacy reusable Swift BoardBuilder asked QuestionBank for every candidate
category; each lookup lowercased and scanned every row. The shipping macOS app
uses the separate web show, so this is not a packaged-game performance claim.
Build position indexes once per successful bank load, preserve original category
spellings and case-insensitive lookup semantics, exact source order, round names,
final fallback and localization. Replace indices on reload; no duplicate clue
corpus or bounded result count. Keep the existing deterministic board/scoring
behavior. Test with 6,053 invented rows and a synthetic localized copy in a fresh
temporary source tree: no real bank, music, learner or application state.
Run zsh Tools/lean-fixtures/run_question_index.sh with an optional exact source-root
for the old baseline. Compare real parent CPU/wall and physical memory; the
index adds some startup work, don't claim its memory is free. No audio code or
assets involved.
