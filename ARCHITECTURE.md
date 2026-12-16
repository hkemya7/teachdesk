# TeachDesk – Architecture Proposal (for approval)

Offline-first PWA for a Grade 6–7 ESL English teacher. Runs on iPhone/iPad from the home screen. No server. All data stays on the device.

## Decisions so far

| Topic | Decision |
|---|---|
| PIN lock | Lock screen only (PIN 4–6 digits + optional Face ID passkey). Data is not encrypted on the device. Backup files can have an optional password (AES-GCM). |
| School year | 4 quarters. Q1 + Q2 = Semester 1, Q3 + Q4 = Semester 2. Report comments can be made per quarter or per semester. Quarter dates can be changed in Settings. |
| Tests | Every test has questions. Each question has a skill tag. The app works out the totals and the skill analysis from those marks. |
| Language | Full bilingual UI. A switch in Settings changes all menus to Arabic and mirrors the layout (RTL). |
| AI | Off by default. Uses your own Anthropic key. Default model `claude-sonnet-5-5`, which you can change in Settings. Sends only anonymized data. |

---

## 1. Architecture

```
┌──────────────────────── iPhone / iPad (Safari home-screen app) ────────────────────────┐
│                                                                                         │
│  UI layer (React + TypeScript + Tailwind)                                               │
│   ├─ Screens (routes)          ├─ Shared components (lists, grid, sheets, mic button)   │
│   └─ i18n (en / ar, RTL)       └─ Theme (light / dark, safe areas)                      │
│                │                                                                        │
│  Logic layer (plain TypeScript, no UI → easy to test)                                   │
│   ├─ analysis/   mastery %, bands, trends, Smart Groups, class stats                    │
│   ├─ comments/   report-card + parent-message generators (sentence banks, variation)    │
│   ├─ io/         Excel import/export (SheetJS), backup/restore, PDF, share sheet        │
│   ├─ ai/         optional Anthropic client + anonymizer                                 │
│   └─ security/   PIN hashing (PBKDF2), WebAuthn passkey, auto-lock                      │
│                │                                                                        │
│  Data layer: Dexie.js → IndexedDB (+ audio blobs)    navigator.storage.persist()        │
│                                                                                         │
│  Service worker (vite-plugin-pwa / Workbox): precaches the whole app → works offline    │
└─────────────────────────────────────────────────────────────────────────────────────────┘
                     │ only when AI is enabled and online
                     ▼
          api.anthropic.com/v1/messages  (anonymized skill scores only)
```

**Main libraries:** React 18, TypeScript, Vite, vite-plugin-pwa, Tailwind CSS, Dexie + dexie-react-hooks (`useLiveQuery`, so the UI updates when data changes), SheetJS (xlsx), Recharts, react-router (HashRouter, which works on GitHub Pages with no server setup), date-fns, html2canvas + jsPDF (for PDFs, see section 5). The Arabic font (IBM Plex Sans Arabic) is bundled with the app so it also works offline.

### Folder layout

```
teachdesk/
├─ public/                 icons, apple splash screens, fonts
├─ src/
│  ├─ db/                  schema.ts, seed (skills, strategies, banks), demoData.ts
│  ├─ analysis/            mastery.ts, trends.ts, groups.ts, classStats.ts
│  ├─ comments/            reportComments.ts, parentMessages.ts
│  ├─ io/                  excel.ts, backup.ts, share.ts, pdf.ts
│  ├─ ai/                  anthropic.ts, anonymize.ts
│  ├─ security/            pin.ts, passkey.ts, LockScreen.tsx
│  ├─ i18n/                en.json, ar.json, useT.ts
│  ├─ components/          BottomTabs, SwipeRow, MicButton, AudioRecorder, Sheet, Badge…
│  ├─ screens/             one folder per area (see screen list)
│  └─ main.tsx, App.tsx
├─ README.md               simple-English guide: install, test on iPhone, deploy
└─ vite.config.ts
```

---

## 2. Data model (Dexie schema)

`++id` = auto number. `&` = unique. `*` = multi-value index. `[a+b]` = combined index. Fields after the `—` are stored but not indexed.

```ts
db.version(1).stores({
  // ── Setup ──
  settings:      'key',                                   // — value (thresholds, language, theme, PIN hash, AI key, quick tags…)
  terms:         '++id, academicYear, quarter',           // — semester (1|2), startDate, endDate
  skills:        '++id, &name, order',                    // — ccStandard ("RL.7.2"), archived
  strategies:    '++id, skillId, builtIn',                // — title, steps, eslTip  (remedial library, editable)

  // ── Classes & students ──
  classes:       '++id, name, academicYear',              // — subject, archived
  students:      '++id, classId, schoolId, name',         // — nameAr, parentName, parentPhone, studentCode (anon code, e.g. "S-7A-04")

  // ── To-Do ──
  todos:         '++id, dueDate, done, priority, classId, studentId', // — title, notes (rich text), createdAt

  // ── Notes & behaviour ──
  notes:         '++id, studentId, classId, date, kind',  // kind: 'academic'|'behavior' — text, tags[], tone('positive'|'concern')
  incidents:     '++id, date, status, classId, *studentIds', // — description, actionTaken, followUp, status 'open'|'closed'

  // ── Tests (summative) ──
  tests:         '++id, classId, date, termId',           // — title
  questions:     '++id, testId, skillId, order',          // — label ("Q3"), maxMarks
  marks:         '[testId+studentId+questionId], testId, studentId', // — score (null = absent / not marked)

  // ── Rubrics (summative) ──
  rubrics:       '++id, name',                            // — criteria[]: { id, name, skillId, levels[4]: {score, descriptor} }
  rubricScores:  '++id, rubricId, studentId, classId, date, termId', // — levels{criterionId: 1-4}, comments{criterionId: text}
  commentBank:   '++id, scope, lang',                     // scope: 'rubric'|'report-opening'|'report-strength'|… — text

  // ── Exit tickets (formative) ──
  exitTickets:   '++id, classId, date, skillId, termId',  // — objective, results{studentId: 'got'|'partly'|'not'}

  // ── Interventions ──
  interventions: '++id, status, reviewDate, skillId, classId, *studentIds', // — smartGoal, strategyIds[], startDate, groupLabel
  checkIns:      '++id, interventionId, date',            // — note, miniScore

  // ── Attendance & tools ──
  attendance:    '[classId+date+studentId], classId, date, studentId', // — status 'P'|'A'|'L'
  pickerState:   'classId',                               // — remainingIds[] (no repeats until everyone is picked)

  // ── Communication & reports ──
  templates:     '++id, kind, lang',                      // kind: 'parent-msg' — title, body with {name} placeholders
  reportComments:'++id, studentId, termKey, classId',     // termKey 'Q1'…'Q4'|'S1'|'S2' — text, lang, edited
  audioClips:    '++id, ownerType, ownerId, createdAt',   // ownerType 'note'|'todo'|'incident'|'checkIn' — blob, mimeType, durationSec
});
```

**Why it is shaped like this**
- Marks are stored one row per student per question, so the grid saves each cell instantly, and the analysis can group the marks by skill.
- Rubric criteria and exit tickets point to the same `skills` table as test questions, so all three feed one shared skill analysis.
- Analysis results are **not stored**. They are worked out fresh from the raw data each time, so they can never go out of date. This is fast enough for a few hundred students.
- `studentCode` is the anonymous ID used for AI and printouts when you want names hidden. Names are never sent to the AI.
- `version(1)` lets later phases add tables or fields safely with `version(2)` migrations, so your data is kept.

### Analysis rules (offline)

| Rule | How it works |
|---|---|
| Skill mastery (summative) | (marks earned on questions with that skill + rubric points for that skill) ÷ (maximum possible) × 100 |
| Bands | ≥ 80 % Strength · 60–79 % Developing · < 60 % Weakness (thresholds editable) |
| Formative (exit tickets) | ✓ = 100, ~ = 50, ✗ = 0. Shown as a **separate** line and badge, never mixed into the summative % |
| Trend | Per skill, per student, in date order across tests and rubrics. Slope > +5 pts = Improving, < −5 = Declining, otherwise Stable. Needs at least 2 data points |
| Class stats | Average per skill, hardest questions (lowest average %), score distribution in 10 % bins |
| Smart Groups | Students whose weakness is the same skill, sorted from weakest up. Each group has a one-tap "Create intervention plan" button |

---

## 3. Screen list

**Bottom tabs:** Home · To-Do · Classes · Analysis · Settings. On an iPad in landscape, each tab shows a list on the left and the details on the right (split view).

| # | Screen | Main contents |
|---|---|---|
| 1 | Lock screen | PIN pad and Face ID button |
| 2 | **Home dashboard** | Due-today banner, today's tasks, open incidents, intervention reviews due, recent notes, latest exit ticket, class weakness snapshot, backup reminder |
| 3 | **To-Do** list | Filters (Today / Upcoming / Overdue / Completed), search, swipe to complete or delete |
| 4 | To-Do editor | Title, rich notes, due date, priority, link to a class or student, mic button |
| 5 | **Classes** list | Class cards, add class |
| 6 | Class detail | Tabs: Students · Attendance · Tests · Rubrics · Exit Tickets · Tools |
| 7 | Student import | Download template → pick file → preview with duplicates highlighted → confirm |
| 8 | Student profile | Header stats, timeline (notes, tags, marks, rubrics, exit tickets, plans, attendance), quick tags, buttons for Parent message / Meeting summary / Report comment |
| 9 | Note editor | Academic / Behaviour, quick tags, mic, audio clip |
| 10 | Incident log + editor | Date, students involved, action taken, open/closed |
| 11 | Attendance | One row per student. Tap to cycle P / A / L. "All present" button |
| 12 | Name picker | Large name display, Pick button, no repeats until everyone is picked, Reset |
| 13 | Test builder | Questions, max marks, skill, CC standard |
| 14 | Marks grid | Spreadsheet-style grid with number-pad entry. Moves to the next cell automatically. Excel template import |
| 15 | Test results | Totals, distribution chart, hardest questions |
| 16 | Rubric builder | Criteria × 4 levels, descriptors, skill mapping |
| 17 | Rubric scorer | Tap one level per criterion, comment bank, auto total |
| 18 | Rubric class view | Average per criterion, lowest-scoring students |
| 19 | Exit ticket | Objective, skill, fast ✓ / ~ / ✗ list, then an instant results screen |
| 20 | **Analysis** home | Class picker. Skill heat-map, trends, Smart Groups |
| 21 | Student analysis | Skill bars (summative and formative), bands, 2–3 strategies for each weakness, "Create plan", optional AI summary |
| 22 | Intervention plans | List (Active / Achieved / Extended / Closed), plan editor, check-ins |
| 23 | Report comments | Class + term picker. Generate all, edit each one, Polish with AI, export to Excel |
| 24 | Parent message | Template picker (EN / AR), preview, copy / share |
| 25 | Meeting summary | Language (EN / AR / both), section toggles, print-styled preview, Share PDF |
| 26 | **Settings** | Language, theme, thresholds, skills, quick tags, strategies, sentence banks, templates, terms, PIN / Face ID, AI, backup / restore, export, demo data |

---

## 4. Build phases

| Phase | Contents | How you test it |
|---|---|---|
| 1 | Project setup, PWA shell, tabs, i18n/RTL, theme, To-Do, Classes, Students + import, Notes, Incidents, Student profile (basic), demo data (part) | Add to Home Screen, then turn on Airplane Mode and check the app still opens |
| 2 | Skills, Tests, Marks grid, Analysis engine, Charts, Smart Groups, Strategy library | Load the demo data, then open the Analysis tab |
| 3 | Excel import/export, Backup/restore (with audio), backup reminder, PIN + Face ID | Export → open the file in Excel; Backup → Clear → Restore |
| 4 | Attendance, Name picker, Parent messages, optional AI | Enter your API key and run an AI summary |
| 5 | Rubrics, Interventions, Report comments, Exit tickets, Meeting summary PDF, Voice notes | The full demo data covers all of these |

After each phase I run a type-check and a production build, fix every error, and test it in a browser (iPhone-sized). Then I give you the steps to test it on your phone.

---

## 5. iPhone limitations

1. **You need Node.js and Git on your PC.** They are not installed yet. I'll walk you through installing them (both are free installers) before Phase 1.
2. **Testing on the iPhone needs HTTPS.** Offline mode, Face ID, and the share sheet only work on a secure address. The easiest way: after each phase, the app is published to GitHub Pages and you open that link on your iPhone. A quick Wi-Fi preview also works for checking the layout.
3. **Speech-to-text:** Apple's speech recognition often doesn't work inside home-screen apps. The app detects this and shows a tip to use the keyboard's 🎤 dictation key, which works well in English and Arabic. Audio clip recording (MediaRecorder) does work.
4. **Face ID** works through passkeys on iOS 16 and later. It is a convenient lock, not encryption. The passkey belongs to the app's web address, so if you move to a new address you set it up again. The PIN always works as the fallback.
5. **PDF:** iOS PDF tools often break Arabic letters. The summary page is rendered exactly as you see it on screen (html2canvas) and turned into a PDF, so the Arabic shape and RTL are always correct. The trade-off is that the text in the PDF is an image (you can't select it). There is also a "Print" fallback.
6. **Data safety:** iOS rarely deletes data from home-screen apps, but it can happen, and data is lost if you delete the app. That's why the backup reminder shows every 7 days and you can save the backup to Files or iCloud Drive in one tap.
7. **AI key** is stored only on this device. Anyone who unlocks the app could see it in Settings, so it is hidden behind the PIN.
