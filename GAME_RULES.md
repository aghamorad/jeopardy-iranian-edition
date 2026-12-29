# Game rules

Rules live in `Web/app.js`; write-in judging lives in `Web/answers.js`. If the
code and this document disagree, the code is right and this document is a bug.

## The board

Three contestants at most, six categories a round, five clues per category.

| Round | On-screen values | Bank lookup keys |
| --- | --- | --- |
| Single (`Round One`) | 10, 25, 50, 100, 200 | 200, 400, 600, 800, 1000 |
| Double (`Round Two`) | 20, 50, 100, 150, 200 | 400, 800, 1200, 1600, 2000 |
| Final (`The Final Round`) | wager only | — |

Values are in millions of toman; see the comment on `SINGLE_VALUES`. The
bank keys are how a clue is looked up in `Web/data/clues.js`, and `clue.value` is
overwritten with the on-screen value when the board is built. **Double does
not literally double Single**: rows four and five go 100 to 150 and 200 to 200.

There is exactly one Daily Double per round, never in the top row (`app.js`, `buildBoard`).

## Whose board it is

**The board belongs to whoever won the last clue.** A correct answer names the chooser
(`S.clueWinner` → `nameChooser`); a clue that ends with nobody right — nobody buzzed,
everyone was locked out, a Daily Double was missed — earned nobody the board, so the next
pick is drawn at random. The show opens on a draw, not on the podium nearest the camera.

While that seat is picking, the board is locked to it: the *Picks* badge on their podium
(`board.picks`), and any other tap refused with a foul sound and a shake (`denyPick`),
because a board anyone can move is a board that is back to being one player's.

A seat that cannot act is not the room's problem. A robot picks for itself on a beat
(`armBotPick`), from a live cell drawn at random so the room cannot tell a robot's turn
from the clock running out. If the chooser has no controller plugged in, any pad may
stand in (`padMayPick`), exactly as the answering floor already allows. At an online
table the engine decides, not the phone: a `pick` from any seat but the chooser's is
dropped, and so is one for a cell that is already gone.

## The clue sequence

Read, then buzz, then answer.

| Window | Seconds | Constant |
| --- | --- | --- |
| Read, before buzzers open | 15 | `READ_SECONDS` |
| Buzz, Single / Double | 20 / 12 | `BUZZ_SECONDS` |
| Answer, once buzzed | 12 | `ANSWER_SECONDS` |
| Pick a tile (round clock) | 20 | `BOARD_SECONDS` |
| Final, per contestant | 30 | `FINAL_SECONDS` |

A press before the buzzers open costs a 1,500 ms lockout from the time of the press (`EARLY_LOCKOUT_MS`), but the button
stays live so the press is punished rather than swallowed.

## Scoring

A correct answer adds the clue value. **A wrong answer subtracts it**, in Single and
Double alike. An answer that runs out the clock is scored as a wrong answer. Not buzzing
costs nothing: when the buzz window expires with nobody in, the clue resolves with no
score change and no lockout.

A wrong answer locks that contestant out for the rest of the clue. The remaining
contestants get a Second Chance, which re-arms the buzzers immediately with the
remaining buzz time. A clue ends on a correct answer, on a Daily Double, or when everyone
is locked out.

## Daily Double

One contestant, chosen at random, answers alone. The wager is a slider from 0 to
`maxWager(player)` = the larger of the contestant's score and 200 (`MAX_WAGER`), with
quarter, half, three-quarters and all-in buttons. There is no second chance, and **a
missed Daily Double loses the wager.**

## Answering

The green room selects multiple choice or write-in for the whole match. Multiple
choice compares the shuffled option index with `clue.correct`. Write-in calls
`Answers.judge` with the answer and aliases, rejecting known confusions and listed
distractors before generous spelling rules. A specificity prompt permits one retry
within the existing answer clock. Robots and online guests use the same rulings.

## Final Jeopardy

Every contestant wagers first, one at a time, using the same `maxWager` rule, zero
allowed. Then each answers the same clue alone, thirty seconds each. Scores move by the
wager. On a shared display, earlier Final write-ins are masked and each seat sees a neutral
receipt. Until the last answer is locked, no answer, score movement, correct-option
highlight or verdict sound is shown; the guest snapshot follows the same rule.
All wagers settle exactly once, and the answer, source and individual score changes
are shown together after the last contestant answers. **The clue value does not double here**; the wager is the whole
stake. Nothing prevents a contestant on or below zero from wagering and going further
negative.

## Ending

Scores sort descending. A tie for first is announced as "A Tie" and no winner is
highlighted; there is no cap on how many contestants can tie.

## The clue record

`Web/data/clues.js`, embedded as `window.CLUES`:

```
id, round, value, category, theme, difficulty, clue, answer, aliases, options,
correct, explanation, book, author, page, period, passage, correctLine, wrongLine
```

`round` is one of `single`, `double`, `final`. Final records carry `value: 0`. `correct`
is an index into `options`. `correctLine` and `wrongLine` are the host's verdict lines.
