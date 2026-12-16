# FORCE — a physics roguelike for F=ma

A turn-based roguelike where solving real past F=ma problems is how you fight.
Branching map, Strike / All-in stances, stacking relics, nemeses that return
on a 1/3/7-day schedule, permadeath runs, and a Tower Boss that is a whole
sealed exam under the clock. Thinking is never rushed: no per-question timers
outside Exam Mode.

## Run it

```bash
npm ci
npm run dev        # http://localhost:5173
```

Other scripts: `npm run build`, `npm run preview`, `npm run typecheck`,
`npm run lint`, `npm test` (Vitest), `npm run test:e2e` (Playwright;
first run `npx playwright install` to fetch a browser).

## Exam content (private, never committed)

Past F=ma exams are copyrighted by AAPT. This repo contains **no** exam
questions, keys, or solutions. You supply your own PDFs for private use:

1. Put exam + solution PDFs in `exams-private/originals/` (git-ignored).
2. `pip install pymupdf pillow`
3. `python3 scripts/process_exams.py` — crops every question as an image,
   tags topic/difficulty estimates, writes `exams-private/library.json`.
   Without keys, every question is flagged unplayable.
4. `python3 scripts/process_solutions.py` — extracts the official answer
   keys (red answer markers in the solution PDFs; multi-accepted supported)
   and crops worked solutions + shared-setup context. A question with no
   official marker stays flagged — keys are never guessed.
5. `npm run dev` — the dev server serves `exams-private/` locally so the app
   loads the library. It is **never** part of `npm run build`.

If you received this project as a zip, copy your `exams-private/` folder into
your clone (next to `package.json`) before `npm run dev`. It is git-ignored,
so it will not be committed or pushed.

Until real questions with keys are loaded, the game runs on 40 clearly
labelled original SAMPLE questions. They hide once playable real questions
exist.

### Training vs Sealed

Each exam is Training (drawn in runs) or Sealed (Exam Mode / Tower Boss
only). The three newest are sealed by default; change it in the Armory.
Sealed questions never appear in runs or hunts. A mock that includes
already-seen questions is labelled "not a fresh attempt".

### Armory

See imported exams, flip Training/Sealed, fix flagged crops/keys/topics/
difficulty, report bad questions from combat (removed until fixed), import
new PDFs by cropping in the browser, and export/import the library
(`.forcelib`) or a full progress backup. Importing overwrites only after
confirmation and validation.

## How a run works

- 3 hearts (max 5, +1 with Inertia). Pick 1 of 3 starting relics.
- Each floor: three choice rows on a branching map, then a boss. Full run =
  3 floors + Tower Boss; Short Climb = 1 floor. Progress saves after every
  action; refreshing never rerolls a question, restores a heart, or awards
  XP twice (answer + run + meta commit in one IndexedDB transaction).
- Combat: choose A–E and a stance. Strike deals 10, a miss costs 1 heart.
  All-in deals 20, a miss costs 2. Enemy HP scales by floor and kind
  (all numbers in `src/game/balance.ts`).
- Relics: Friction, Momentum, Lever, Spring, Flywheel, Pulley, Inertia,
  Gravity Well, Conservation (rare), Escape Velocity (rare). No duplicates;
  effect order is deterministic and unit-tested.
- Missed questions become named nemeses. They return after 1, then 3, then
  7 days; three correct encounters destroy one (+50 XP, trophy). Hunt mode
  fights all due nemeses with no hearts at risk.
- XP: 10/20/35 by difficulty, first correct answer only. Levels unlock
  relics. Death keeps XP, level, stats, nemeses, trophies; loses hearts and
  the current build.
- Exam Mode / Tower Boss: a whole sealed exam, 25 questions in original
  order, 75 minutes, mark for review, free navigation, no feedback until
  submission. The timer survives refresh and auto-submits. Scoring is in
  `BALANCE.exam` (1 point per correct, no penalty, g = 10 N/kg) — check the
  newest exam's instructions and adjust if they change.

Keyboard: A–E choose, S Strike, I All-in, Enter attack/continue.
Effects are under a second and respect reduced motion. Sound is off by
default (toggle in Settings; no sounds are wired yet).

## Architecture

```
src/game/      pure TypeScript rules (balance, combat, map, relics, draw,
               nemesis, rng, xp, run, samples) — no React
src/features/  exam mode, armory/importer, shared UI
src/db/        Dexie (IndexedDB) schema, transactions, backup
src/store/     Zustand UI state
src/components/ enemy SVG art
tests/unit/    Vitest: damage, every relic, drawing, sealing, nemesis
               dates, XP, map reachability, private-library integrity
tests/e2e/     Playwright: new run, miss, refresh, finish, hunt nemesis
scripts/       private PDF processing (output stays in exams-private/)
```

## Limitations

- Topic/difficulty tags from the processing scripts are estimates; edit
  them in the Armory.
- A question whose official solution PDF has no answer marker stays flagged
  unplayable until you set its key in the Armory.
- The 2017 solutions file contains answer markers only, so those questions
  have keys but no worked-solution images.
- Library edits are stored as a delta over `exams-private/library.json` in
  IndexedDB; deleting the private folder reverts to sample questions plus
  your delta.
- Works offline after `npm ci` (PDF.js worker is bundled, no CDN), but the
  private library is served by the dev server only — a production build
  deliberately contains no exam content.
