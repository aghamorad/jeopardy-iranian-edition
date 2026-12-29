![GENIUS! — The Iranian Edition](Web/assets/logo-wordmark.png)

# GENIUS! — Iranian Edition (نابغه! — نسخهٔ ایرانی)


## Version 2.1.2 — full audio release source

This distribution retains the show's existing 281 owner-provided audio assets,
including soundtrack, effects and host/course voices, without changing their
bytes. Play the extracted Web folder locally with your browser or build the
Mac app from this Git checkout. The archived silent edition is a separate
optional distribution, not a substitute for this one.

No commercial Persian font files are distributed; the original preferred face
may be used if it is installed on your own device. The Web banks retain all
6,051 aligned MAIN questions per language and all three course editions.
Private authoring evidence, raw source passages, historical versions and audio
masters are intentionally absent from this public release projection. The
legacy native engine's archival provenance tests and generator require a
separate owner-held archive; do not invent or publish that evidence.

The public installer links refer to **actually listed release assets**. Older
installers and the existing hosted site may remain on their previous version
until they are separately built, verified and explicitly deployed. GitHub
stable releases are the update authority; the Pages feed is a fallback only.

[![Play on GitHub](https://img.shields.io/badge/Play%20on-GitHub-24292F?style=for-the-badge&logo=github&logoColor=white)](https://aghamorad.github.io/jeopardy-iranian-edition/)
[![Browse releases](https://img.shields.io/badge/Browse-GitHub%20Releases-24292F?style=for-the-badge&logo=github&logoColor=white)](https://github.com/aghamorad/jeopardy-iranian-edition/releases/latest)
[![Add Genius Iranian Edition to SideStore](https://img.shields.io/badge/Add%20Genius!%20Iranian%20Edition%20to-SideStore-0A4D91?style=for-the-badge)](https://aghamorad.github.io/jeopardy-iranian-edition/sidestore/)
[![Languages](https://img.shields.io/badge/Languages-English%20%2B%20Persian-6A3D9A?style=for-the-badge)](https://aghamorad.github.io/jeopardy-iranian-edition/)
[![Available on](https://img.shields.io/badge/Available%20on-iOS%20%7C%20Android%20%7C%20macOS-4C6A72?style=for-the-badge)](https://github.com/aghamorad/jeopardy-iranian-edition/releases/latest)

Ask an Iranian about Iranian history and the answer comes immediately. Ask the next
Iranian and the answer is different, and just as immediate. This game is built on that.

Three contestants, six categories a round, one buzzer each. Single Genius, Double
Genius, a Daily Double hiding in each round, and a Final where you wager before you see
the clue. The categories are the ones people actually fight about: empires that fell
apart, revolutions that went sideways, poets, oil, and whatever your uncle is so sure
about.

Play it in a browser: <https://aghamorad.github.io/jeopardy-iranian-edition/>

## One game, two languages

At the splash you choose a language, and everything downstream follows: the menus, the
board, the clues, the rulings, the host's snark. Persian is the same show with the same
6,051 aligned clues per language. Persian is written right-to-left with IRANSansWeb when installed locally, otherwise the device fallback. It carries a `[BETA]`
seal while the host is still speaking English.

It is one build. There is no separate Persian download, and no version of the game that
is missing it.

## Two ways to answer

Chosen per match, in the green room:

- **Multiple choice** — four options, pick one.
- **Write-in** — type it. Judged generously, because Persian spells the same name more
  than one way. Typos are forgiven, a dropped article is forgiven, a surname on its own
  is accepted, and if the name you gave belongs to a real person who merely isn't the one
  asked for, the host cuts in and asks which one you meant rather than ruling you wrong.

## Robots who have opinions

The other two seats don't have to be human. Three robots will take them, at any of four
difficulties — *Cable Access*, *Nostalgia*, *Your Uncle*, *The Archive*. They buzz, they
answer, they wager, they get locked out, and they are not above a bad guess.

## Three courses, sitting beside it

MAIN is the boxed edition — the whole corpus at once. Three courses live next to it, each
a self-contained folder under `Web/courses/` with its own two banks, its own stage, its
own reading shelf and its own professor:

| Course | Professor | Clues |
| --- | --- | --- |
| Iran in World Politics | Dr. Eskandar, University of St Andrews | 693 |
| The Qajars | Dr. Stephanie, University of Oxford | 512 |
| The Pahlavis | Dr. Stephanie, University of Oxford | 512 |

They play by the same rules and carry the same receipts — book, author, page — but a
course deals only its own bank, and MAIN deals only MAIN's. Nothing is merged at runtime,
so a course cannot leak a question into the show. You pick one on the same splash screen
that asks for your language, and `?ed=` in the URL carries the choice in a link.

## Take it with you

Four builds, all on the [Releases page](https://github.com/aghamorad/jeopardy-iranian-edition/releases/latest):

| File | Size | Runs on |
| --- | --- | --- |
| `Genius-Iranian-Edition-macOS-universal.zip` | 76 MB | macOS 14 or later, Intel or Apple silicon |
| `Genius-Iranian-Edition-iOS.ipa` | 77 MB | iOS or iPadOS 17 or later, iPhone and iPad |
| `Genius-Iranian-Edition-Android.apk` | 75 MB | Android 7.0 or later |
| `Genius-Iranian-Edition-web.zip` | 11 MB | any browser — unzip and open `index.html` |

The first three are the web show in a native shell, so they carry the same `Web/` tree the
zip does. Take the zip if you want the show without installing anything.

Same clue bank, music, host voice, and icon in all four versions. The
Mac one has both architectures inside a single binary. The iPhone one is the entire show
packed up; a local match needs no network. Online play and a requested update check use the network.

The one place the three are not interchangeable is the buzz in your hand. No version of
Safari has ever had a Vibration API, so in a browser on an iPhone the buzz is drawn and
sounded but never felt. The native build answers the page with the platform's own feedback
generator instead: a heavy knock when you take the floor, a light one when somebody beats
you to it, iOS's error pattern when you jump the lamp. Android browsers feel it either way.

### Installation and signing

In the private QA build, the update card checks only when opened. On Mac and Android it opens the official release page; on iOS it opens SideStore, or the release page if SideStore is unavailable. It never silently replaces the running game. On the web, a requested refresh updates only this game and keeps other offline apps intact.

The Mac QA build is ad-hoc signed, not notarized. Keep Gatekeeper in place; a notarized public build and an actual upgrade/rollback test are separate release requirements.

The Android APK is self-signed and installable directly. Android will ask you to allow the
browser or file manager to install unknown apps. Keep the same APK signing key for future
updates; a differently signed APK cannot update this one in place.

On an iPhone the `.ipa` will not install by dragging it into Finder. It is unsigned and has
to be re-signed with an Apple ID first, which is what the tools below are for.

### Getting the .ipa onto an iPhone

Pick the one that fits the computer you actually have:

- **[SideStore](https://sidestore.io)** — signs on the phone itself. Set it up once with a
  computer, then install and refresh from the device, no cable again. Closest thing here to
  a normal app.
- **[AltStore](https://altstore.io)** — the original. Wants AltServer running on a Mac or PC
  on the same Wi-Fi whenever you install or refresh.
- **[Sideloadly](https://sideloadly.io)** — no app on the phone at all. Plug it in, drop the
  `.ipa` on the window, type your Apple ID, and it signs and installs over the cable. Least
  setup, most repetition.
- **[LiveContainer](https://github.com/LiveContainer/LiveContainer)** — one host app that
  runs the `.ipa` inside it, so the game doesn't eat one of your three app slots.

All of them want a free Apple ID, and a free Apple ID comes with two rules: the app dies
after **seven days** and has to be refreshed, and you get **three** sideloaded apps at a
time. If your iOS version is inside
[TrollStore](https://github.com/opa334/TrollStore)'s range, use that instead. It signs
permanently and every caveat above stops applying.

Use your own Apple ID. Signing someone else's app with yours is a fine way to lose your
account.

## The clues have receipts

There are 6,051 clues in each language. Public play rows include book, author and page
where applicable. Supporting passages and editorial rationales stay in the archive;
they are not sent to players or included in the shipped Web bank. A missing chapter
heading is not invented.

Sixty-one books are behind that bank, shelved by period:

| Shelf | Books |
| --- | --- |
| General history, multi-era | 4 |
| Safavid, Afsharid & Zand, 1501–1796 | 3 |
| Qajar & Constitutional, 1796–1925 | 3 |
| Pahlavi & Mosaddegh, 1925–1979 | 10 |
| Revolution & Islamic Republic, 1979–present | 9 |
| Biographies & memoirs | 8 |
| Society, culture & ideas | 12 |
| New additions, 2026-09 | 12 |

The bank runs across 1,298 category titles and 6,051 clues, from Safavid chronicles to cinema
history to the 1953 coup. Single-round clues are worth 10 to 200 million toman; the Double
round runs from 20 to 200.

## One game, three front ends

The show is a build-free static web build under `Web/`, which plays on its own in a
browser. The macOS and iOS apps are native shells wrapped around that same tree. One show,
three ways to open it.

| Path | What it is |
| --- | --- |
| `GameEngine/` | A Swift rules engine. **Neither app imports it** — only `Tests/` does. See `ARCHITECTURE.md`. |
| `App/` | The macOS and iOS shell: three Swift files wrapping a web view. |
| `App/Resources/` | The app icon, plus a legacy store of stage art and sounds. Only `AppIcon.icns` is used. |
| `QuestionBank/` | MAIN's materialized archive and append-only batch ledger. |
| `Tests/` | Test runner. An executable target, not XCTest. |
| `iOS/` | iOS shell. Generated from `project.yml`. |
| `Web/` | Static web build. Desktop and mobile. No build step. |
| `Web/courses/` | The courses, one self-contained folder each: registration, skin, two banks, art. |
| `Course/` | The authoring lab for a course — template, converter, spec. Nothing here ships. |
| `Versions/` | The web build frozen, one folder per release. Kept so a working show can be got back to. |
| `Tools/`, `script/` | Build and content tooling. |
| `Sources/` | The books the clues came from, in `MAIN CORPUS/` and `COURSES/`. **Not in the repo.** See below. |

## Building it on macOS

Needs macOS 14 or later and Swift 5.9 or later.

```bash
./run_game.sh
```

That compiles a release build, assembles a fresh bundle in a unique folder under `dist/`, and launches
it. To get the bundle without the launch:

```bash
GENIUS_OUTPUT_DIR="$(mktemp -d)" ./build_release.sh --universal
```

Tests:

```bash
./run_tests.sh
```

## Freezing a version

Every release also freezes the web build under `Versions/`, so a show that worked can
always be got back to even if `Web/` goes sideways later. Names only go forward — the
script refuses to overwrite a folder that already exists.

```bash
./snapshot_web.sh beta-3
```

## iOS

The Xcode project is generated, not committed, so `*.xcodeproj` stays gitignored and
cannot drift away from the spec that produces it.

```bash
brew install xcodegen
cd iOS && xcodegen generate
```

Then open `iOS/JeopardyIranianEdition.xcodeproj`. The app icon, the asset catalog and the
Info.plist are committed. Only the project file is generated.

## Web

`Web/` is the same show with no build step: plain HTML, CSS and JavaScript, the same
clues and scoring and audio as the Swift app. Double-click `index.html` and it runs off
`file://`, because the clue bank is embedded as `window.CLUES` instead of fetched over
HTTP. The layout changes between laptop and phone; both touch and keyboard work.

To serve it:

```bash
python3 -m http.server 8788 --directory "Web"
```

Then open <http://localhost:8788>.

`Web/data/clues.js` is a derived copy of `QuestionBank/verified_clues.json` — the same
clues re-serialised as `window.CLUES`, written out by
`Tools/render_bank.py` through a fixed field map, so the two cannot drift. Edit
the archive and regenerate; a hand edit to the play file is overwritten.
`Web/data/clues_fa.js` does the same for the Persian bank as
`window.CLUES_FA`. `Web/i18n.js` holds every string in both languages, in two tables kept
at exact parity. `Web/answers.js` is the write-in judge. `Web/assets/beta-stamp.svg` is the
seal that marks the Persian edition.

The courses live under `Web/courses/`, one folder per course, and each carries its own two
banks under globals of its own — `window.COURSE_CLUES_<ID>` and `..._FA`. The engine deals
a show only the array it registered, so MAIN plays only MAIN and a course plays only
itself. Which bank you are writing, and how to add a course, is in [AGENTS.md](AGENTS.md).

Both editions ship in every build. The app bundles copy the whole `Web/` tree unmodified, so
the macOS and iOS apps carry the Persian edition, and every course, exactly as the web
build does.

The design contract — palette, type stacks, geometry, components, and the look that is
permanently discarded — is [STYLE_SHEET.md](STYLE_SHEET.md).

## Controllers

Plug in one controller per contestant. The first one is Player 1, the second is Player 2,
and so on, and each controller buzzes for its own player only. Every controller also
drives the menus and the board: d-pad or left stick to move, A to choose, B to go back,
Start for the match menu.

## What is not in this repo

`Sources/` is 1.2 GB of the books the clues were written from — `MAIN CORPUS/` for the main
game, `COURSES/` for the course readings — and they are copyrighted, and several of them
sit close to GitHub's per-file limit. So they stay on my disk. Everything you need to
build and play is here. Everything you need to write new clues is not.
