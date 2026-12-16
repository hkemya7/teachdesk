# Changelog

All notable changes to TeachDesk. Versions follow the app's release order (0.x while it is being built).

## 0.10.0 — Today on Home (2026-10-31)

### Added
- **Today** on Home: one compact card per class taught today, with attendance (or a button to take it), the
  students absent, tasks due, intervention reviews due, and **Reteach next** (the weakest skill below 70% from tests and
  class activities, and the most-missed words of the class's word sets). One tap: **Game** (opens Class Mode → Games
  with those words), **3 min** (opens Class Mode with the 3-minute timer already running) or **Class Mode**.
- **Teaching days** for each class (class → ✏️): Home then shows only today's classes (with "Show all classes").
  Without days, every class shows.

## 0.9.0 — Exit tickets, rubrics and intervention plans (2026-10-31)

### Added
- **Exit tickets** (class → More → Exit tickets): 3–5 questions, each tagged to a skill, or 5 questions made from a
  word set (words to review first). Mark each student in a fast grid (tap: ✓ → ½ → ✗ → empty; ✓✓ = whole row).
  Results feed Analysis → *Activities* and each student's timeline; the latest ticket shows on Home.
- **Rubrics**: a library (Settings → Rubric library) with a ready-made "Paragraph writing" rubric (5 criteria × 4
  levels); make your own with criteria tagged to skills. Class → More → Rubrics → *Score with a rubric*: name the task
  (e.g. Writing 1) and tap a level per criterion for each student. A gradebook column can take its value from a
  rubric (Gradebook → ✏️ columns → 📐), like test links. Rubric results show on the student's timeline.
- **Intervention plans**: *Create intervention plan* in Smart Groups, in Gradebook → Need support, and on a student's
  weak skill. A plan keeps the students' starting %, a goal, strategies and a review date. On the review date it
  shows on Home under *Intervention reviews due*. The plan page shows before → now per student, check-ins, re-checks
  (an exit ticket for just those students, or a mini game), *Add to Tracker 70%*, and Achieved / Extend 2 weeks / Close.
- Excel: **Exit Tickets**, **Rubric Scores** (per criterion, total, %) and **Intervention Plans** (with starting %
  and check-ins) sheets.
- Demo class: an exit ticket, a scored rubric task and an intervention plan due today.

### Changed
- Analysis source "Games" is now **Activities** (games, Class Mode answers and exit tickets).
- The "Coming in phase 5" placeholders are gone.

### Fixed
- Home no longer scrolls sideways on a phone when a task has a long title.

## 0.8.3 — Parent reports and a tidier Home (2026-10-31)

### Added
- **Parent reports** (class → More → Parent reports, or Analysis → Need support / Smart Groups): every student below
  70% in a test skill or a gradebook part is listed with those areas. Tap a student to write a message for the
  parents in English, Arabic or both: with AI (it receives only the areas and percentages, never names; names are
  added on the device) or with the built-in template (works offline). Edit, then copy, share or send with
  WhatsApp. Drafts are saved; "Write all with AI" prepares every report in one go.
- Home → Today's tasks: ticked tasks move to a **Completed today** list (tap the circle again to undo).

### Changed
- Home shows **Today's notes** only, so the list starts fresh every day. Notes are not deleted: they stay on each
  student's profile and timeline.

## 0.8.2 — Updates arrive without reopening (2026-10-31)

### Fixed
- An open TeachDesk tab now checks for a new version every 30 minutes and whenever you return to it, so a laptop
  that stays open does not keep running an older version (and an older importer).

## 0.8.1 — Excel import matches the school gradebook (2026-10-31)

### Fixed
- **Q1 sheets imported too low.** In Q1 the extra-selection quiz column is titled just "QUIZ" (later quarters say
  "extra selection"), so it was skipped and Total Quizzes, Tests analysis and the Total came out 4–5 points low.
  It is now read as the extra-selection quiz. Checked against a full Q1–Q4 workbook: every student's Total, Quizzes,
  Tests and Tests analysis now match the sheet.

### Added
- **Tracker 70% sheet import**: each student's Case, Weakness reasons, Action plan, Progress notes and Comments are
  saved to the app's Tracker 70% (filled cells only; nothing is erased). Several choices in one cell are split
  correctly, even reasons that contain commas. The sheet's drop-down items are added to the app's lists, without
  near-duplicates ("hetrogenous" / "heterogeneous").

## 0.8.0 — Vocabulary games and a better Analysis (2026-10-23)

### Added
- **Analysis: choose where the data comes from.** *Tests* (skill marks), *Gradebook* (the class gradebook imported
  from Excel or typed in), *Games* (vocabulary games and Class Mode answers) or *Tests + games*. It picks a sensible
  default: tests if the class has test marks, otherwise the gradebook.
  - **Gradebook analysis** per quarter: class average per part (Class Work & Project, Homework, Quizzes, Tests,
    Writing, Tests analysis %, Total), every student's results, and who needs support (Tests analysis below 70% →
    Tracker 70%, total below 60, and each part below 70%).
- **Word sets** (class → More → Word sets, or Class Mode → Games): words with part of speech, simple definition,
  example sentence, Arabic, synonym, antonym and a picture (shrunk to 800 px, saved on the device, in backups).
  Paste a list, import from Excel, fill missing details with AI (only the words are sent), duplicate, share as a
  small file with colleagues, link to several classes.
- **12 vocabulary games** in Class Mode → Games: Flash Reveal, Meaning Match, Fill the Gap, Picture Guess,
  Unscramble, Mystery Word, True or False, Part-of-Speech Sort, Synonym / Antonym, Memory Pairs, Quiz Board and
  Tic-Tac-Toe Teams. Games a set cannot play yet say what would unlock them.
  - Modes: name picker (fair turns, absent skipped), teams (✓ 2 points, ½ 1 point on the scoreboard), warm-up
    (nothing recorded). Options: number of questions, time per question, reveal after marking or on tap.
  - Every word is asked once before repeats; **missed words come first** and students who missed them are picked a
    little more often (spaced review).
  - End screen for the class (team scores, class %, words to review; never names) and a teacher-only summary.
- **Assessment from games**: each answer is saved per student and word. Word sets show % per word and a
  **Reteach these words** button (adds a task and starts a mini game). Student profiles get a *Class participation
  and games* card. Setting: *Count games in skill mastery* (off by default).
- Excel: **Word Sets**, **Game Results** and **Word Mastery** sheets.
- Demo class: two word sets and two played games.

### Changed
- Database version 4 adds word sets, words, pictures and game sessions. Existing data and old backups are kept.

## 0.7.1 — Class Mode fixes (2026-10-23)

### Fixed
- **Groups now show on the projector.** Switching to the projector no longer clears groups you just made, and the
  saved set used as teams is shown when nothing new is on screen.
- **Seating works straight away.** Everyone starts seated in class-list order in a grid sized for the class
  (25 students → 6 × 5), so a pick lights up a desk immediately. A note shows if any students have no desk.
- **Dragging seats with a mouse is forgiving**: a drop between two desks goes to the nearest desk.
- **Projector privacy**: tapping a desk on the projector only asks that student (the attendance and quick-tag box
  no longer opens on the big screen), and the settings panel hides the focus option there.

### Added
- **Ask this student**: tap a desk (or choose it in the student's box) to ask that student directly; their desk
  lights up and you can record the answer. It counts as their turn in the round.
- A *Pick a name* button on the seating chart in projector mode.

## 0.7.0 — Class Mode (2026-10-23)

### Added
- **Class Mode** (class page → *Class Mode*, or Home → *Class Mode*). Replaces the Name picker; the old address still works.
  - **Name picker**: pick one, several or a team; shuffle animation (off with "Reduce motion"); sounds on/off.
    Fair rounds and absent skipping as before.
  - **Record the answer** after a pick: ✓ correct / ½ partly / ✗ not yet / ⏭ pass, or a quick tag. Answers are saved
    and appear in the student's timeline (with *Today's skill*, if chosen). Undo is one tap.
  - **Focus skill** (settings): students below 70% in today's skill are picked a little more often (at most twice
    as likely). Nothing about this is shown on screen.
  - **Timer**: big countdown, a prominent *3 minutes* button, 1 / 3 / 5 / 10 min presets, custom time, +30 s,
    end sound. It keeps running while you use other tools (small clock in the header).
  - **Groups**: random, mixed-ability (from test marks) or same-need (from Smart Groups). Save and reuse;
    a saved set becomes the teams for *Team* picks and the scoreboard.
  - **Seating chart**: drag desks (mouse or finger) or tap a student, then a desk. In class, tap a desk for
    attendance, a quick tag or a note. A pick lights up the student's desk.
  - **Scoreboard**: team points with + / −, rename teams, teams from saved groups. Saved per class.
  - **Projector mode** (button or `F`): full screen, large text, high contrast, controls hide by themselves.
    Never shows marks, results, notes, behavior tags, incidents or skill labels.
  - **Keyboard**: `Space` pick (or start/pause the timer), `1` / `2` / `3` / `P` record, `T` timer, `G` groups,
    `S` seating, `B` scoreboard, `N` picker, `F` projector, `Esc` exit.
- Excel export: new **Oral Responses** sheet (class and all-data workbooks) and **Saved Groups** sheet (all data).
- Demo class: seating chart, saved groups, scoreboard and recorded answers (removed by *Clear demo data*).
- Tips for each Class Mode tool; the welcome guide mentions Class Mode.
- Developer checks: `npm run test` (Vitest: picker fairness, focus weighting, groups, seating, database upgrade,
  backup round trip), `npm run lint` (ESLint) and `npm run check` (both plus the type check).

### Changed
- Database version 3 adds four tables (`responses`, `groupSets`, `seating`, `classMode`). Existing data is kept;
  backups from 0.6.0 still restore. Backups, *Erase all*, deleting a student or class all include the new tables.
- All animations stop when the device's "Reduce motion" setting is on.

### Fixed
- Results page and Analysis cards no longer make the page scroll sideways on phones.

## 0.6.0
- New design, welcome guide, tips, Getting started checklist, test report (built-in and optional AI).

## 0.5.0
- One "Import from Excel" for class lists, gradebooks and test analysis.
