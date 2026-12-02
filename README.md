<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="icons/logo-dark.svg"><img src="icons/logo.svg" width="360" alt="Merge."></picture></p>

Merge is a revision app for French high-school students. You import a lesson (PDF, photos of a notebook, PowerPoint, Word, a Genially link or pasted text) and Merge turns it into a summary and flashcards, then helps you learn them: spaced repetition, quizzes, written tests, games, audio, and an AI teacher. What is generated from a lesson comes from that lesson only.

The interface is in French. It runs on phones (installable as a PWA) and on desktop. This README is written for someone taking over the project: what the app does, how the code is organised, how to run, test and deploy it, and the rules followed so far. Every product and technical decision, with its reason, is logged in French in [DECISIONS.md](DECISIONS.md) (newest at the bottom). Read its last sections before changing a screen.

## What the app does

The bottom bar (left sidebar on desktop) has six tabs: **Accueil, Matières, Prof, Planning, Progrès, Réglages**.

- **Accueil**: the big "À réviser aujourd'hui" card at the very top (daily goal ring, streak, one big revise button) next to the next test ("Prêt à N %"); small hints below it (tonight's reminder, resume, grade to enter for a past test); then subject tiles with icons, the week and the plan of the day. The coin balance is in the top bar.
- **Matières**: a grid of subject tiles (drawn icon chosen from the subject name, chapters and cards, next test, mastery bar). A subject screen is a revision plan: "À réviser aujourd'hui" with a big "Réviser" button on the weakest due chapter, a "revise the whole subject" link under it, then chapters sorted from least to most mastered (folders and "new" buttons in their header), "Pour l'examen" (method sheet, past exam papers), and its tests in small at the bottom (chapters of each test, bet on the grade, past tests with their grade).
- **Chapter screen**: mastery ring, a big "Réviser maintenant" button (flashcards), shortcuts (Résumé, Quiz, Interro écrite, Contrôle, Schémas when the chapter has a real diagram, favourite tools, Demander au prof), and every other tool inside "Plus d'outils":
  - Comprendre: Feuille blanche (blurting), Feynman, Texte à trous, Face à face (confused notions), Pièges, Exercices guidés, Carte mentale.
  - Fiches: one-page A4 revision sheet, my mistakes.
  - Oral et audio: Khôlle (oral questioning with speech recognition), Écouter (tabs "Lecture" and "Mains libres", including "Cours expliqué": an AI-written audio explanation covering the whole lesson section by section, cached in `ai_cache`). Summaries also have a floating highlight toolbar beside the selected text (5 colours, bold, remove).
  - Jouer: Boss, Flash 60 secondes (faster and faster), Associer (series of 6 pairs, replay or new series).
  - Variants: "Seulement les difficiles" (flashcards), "Interro chronométrée" (written test against the clock).
  - Old routes (`#apprendre-`, `#blanc-`, `#difficiles-`, `#bus-`, `#libre-`, `#questions-`, `#planche-`, `#vraifaux-`, `#stats-`) still work so old links and notifications never break.
- **Flashcards**: FSRS scheduling (`ts-fsrs`), Faux / Juste / "Juste, mais à revoir bientôt" / "Trop facile", undo, optional typed answer, notes, highlights, read-aloud, schema cards (the notebook photo cropped to the diagram; on the question side the label that is the answer is covered by a "?", on the answer side it is highlighted). The chapter test (Contrôle) unlocks at 100 % mastery.
- **Prof**: a chat with an AI teacher. Answers are streamed (the text appears while it is written) and formatted like a modern chat app: headings, lists, tables, notes, LaTeX formulas, **interactive formulas** (tap a value, the result is recomputed by a small safe calculator), its own **SVG diagrams** (sanitised) and the **real cropped diagrams** of the linked chapters (`[[schema:ID]]`). It teaches step by step: a plan for the chapter with a progress bar, a short explanation, then practice exercises to validate each notion before moving on, and a final chapter exam. Suggested replies appear under its last message. It remembers the student between conversations (a short memo in `merge.profmem`) and knows the upcoming tests, the most failed cards and the mastery of each chapter. Messages can be copied, the last answer regenerated, the last question edited. Files can be attached (PDF, PowerPoint, Word, LibreOffice, text, photos, read on the device like an import): all their text is sent, and up to 120 pages that contain images or drawings are uploaded to `cours/<user>/prof/`, read once by the server and deleted. Voice input works here too. On desktop, the conversation sits in the middle with the history on the right; tapping the Prof tab again starts a new conversation; an empty conversation suggests the last chapters worked on.
- **Planning**: a day timeline mixing school lessons (from the timetable, read by the AI from a photo or PDF) and revision blocks. The "+" menu at the top right holds the day actions: ask the AI (describe your day in words or by voice), add a test, no school that day. A test is shown inside that subject's lesson hour. The round "+" button adds a revision block. Month calendar view too. On desktop, a side column sums up the day and lists the next tests.
- **Progrès**: a level path with the next reward, the next badges, then tiles: shop (coins, and coins at stake in bets), Duo (two students share statistics only, through an invitation code or link), rewards, weekly report, mistakes, statistics. The shop also has a **coin wheel** (hard on purpose, 5 spins a day).
- **Bet on a test grade**: when a test is set, the student can aim for a grade (10 to 20) and stake coins (10 to all). The stake is locked until the real grade is entered after the test. Goal reached: stake × (1 + (goal − 8) / 6), so ×1.33 for 10, ×2 for 14, ×3 for 20; one point short: half the stake back; lower: stake lost. Stored in `merge.paris` (synced like the rest), counted in `coinsInfo()`.
- **Réglages**: an iPhone-style list (profile, revision and voice, reminders, timetable, appearance, AI usage, sharing, archives, delete my data). One section opens at a time.
- **Motivation**: points, levels, badges, a daily streak with one freeze per week, a shop paid with coins earned by studying (themes, animated backgrounds, mascot outfits, card styles, titles, chests). Optional real-life gifts are only shown to accounts enabled in the admin page; their list is kept in the database (`app_secrets`, name `gifts`), not in this repository, and read with the SQL function `my_gifts()`.
- **Chapters at rest**: once the test of a chapter is over, the chapter leaves the daily review by itself (a switch on the chapter screen puts it back).
- **Imports**: progress chip with a cancel button. Chapter > Gérer le chapitre > *Fichiers importés* lists every imported file (name, date, pages).
- **Voice input** (Prof, Feynman, Feuille blanche, Écouter > Sur mesure, Planning): up to 20 minutes, recorded in 2-minute parts transcribed by the AI. On Chrome, Edge and Android, the browser's speech recognition writes the text live while you speak, then the AI's transcription replaces it at the end; on iPhone the text is written at the end.
- **Reminders** (Web Push): daily reminder only if the student has not studied yet, "your streak ends tonight" at 9 pm, test reminders (one week, three days, the day before, the morning). Quiet weekends and school holidays (French zones A, B, C) are options.
- **Admin page** (`/admin`, password protected): tabs "Élèves" (screen time, AI usage, level, coins), "Transférer des chapitres" (copy finished chapters from one student to another: cards with progress reset, summary, lesson text, AI content, photos; no AI request), "Cadeaux en vrai" (access and requests) and "Boutique de chacun".

## Architecture

Merge is a static site (plain HTML, CSS and JavaScript, no framework, no bundler) that talks to a Supabase project. All AI calls go through Supabase Edge Functions to Gemini on Google Vertex AI; the browser never sees any credential.

```
Browser (static site, installable PWA)
  ├─ Supabase Auth            Google sign-in
  ├─ Supabase Postgres        data, Row Level Security on every table
  ├─ Supabase Storage         bucket "cours" (imported photos/pages), bucket "voix" (cached audio)
  └─ Supabase Edge Functions
        ├─ ai       study tools (quiz, test, summary, cloze, mind map, sheet…), cached per chapter
        ├─ studio   server-side imports, Prof chat, timetable reading, dictation, day planning
        ├─ remind   push reminders (pg_cron every 15 min)
        ├─ voix     natural read-aloud voice, each sentence cached
        ├─ admin    data for /admin
        └─ diag     real-AI diagnostic for schema reading (no student data)
```

### Front end

- `js/src/NN-*.js` are numbered pieces of one big IIFE. `node tools/build-app.js` concatenates them into `js/app.js`, the only script the browser loads. **Edit `js/src/`, never `js/app.js`.** The tests check that `js/app.js` is up to date.

  | File | Content |
  |---|---|
  | `00-base.js` | helpers, icons (`I.*`), Markdown and LaTeX rendering |
  | `01-outils.js` | storage helpers, synced keys (`SYNC` regexp: localStorage keys mirrored to the `user_kv` table), sheets, toasts |
  | `02-donnees.js` | loading data into `state` (subjects, chapters, cards…), mastery, streak |
  | `03-connexion.js` | sign-in, onboarding, the tab bar (`TABS`, `drawTabs`) |
  | `04-niveaux-boutique.js` | levels, coins, shop, gifts |
  | `05-accueil-chapitres.js` | home screen, chapter screen, the list of tools (`MODES`, `MODE_MAIN`, `MODE_VAR`, `MODE_CATS`) |
  | `06-import.js` | import screen, file reading in the browser, import jobs and the floating progress chip |
  | `07-session-cartes.js` | flashcard sessions, schema cards |
  | `08-reglages-outils.js` | settings, search, tutorial |
  | `09-matieres-calendrier-progres.js` | subjects, folders, calendar, Progrès |
  | `09b-journee.js` | Planning (day timeline) |
  | `09c-exos.js` | Prof tab |
  | `10-modes.js`, `11-modes-suite.js` | study modes and games |
  | `12-navigation.js` | `route()`: picks the `screenXxx` function from the URL hash |

- **Caching AI output**: generated content is kept in memory, in `localStorage` and in the `ai_cache` table (one row per chapter and kind), so reopening a tool never costs a second call. When the daily quota is reached, a fixed message appears and every non-AI tool keeps working.
- **Service worker** (`sw.js`): network first with `cache: "no-cache"`, registered with `updateViaCache: "none"`, and the page reloads once when a new worker takes over. **Bump the cache name (`merge-shell-vNN`) at every release**, otherwise phones keep old files.

### Edge Functions

All are in `supabase/functions/`. Internal calls (pg_cron, one import step calling the next) are authenticated with the `cron` value of `app_secrets`, sent in the `x-cron-secret` header.

- **`studio`** (`index.ts` + `titre.mjs` for automatic chapter names + `schemas.mjs` for schema markers and duplicate cards). Deployed **without** JWT verification (it checks the user itself). Actions:
  - `import_start`, `import_step`, `import_resume`, `sweep`: imports run as jobs in `import_jobs`, in steps (`img` → `gen` → `save` → `verify`), each step one function call that calls the next, so an import continues when the app is closed and a push notification announces the result. Each step has a deadline (105 s for photos, 130 s otherwise) to stay under the platform's wall-time limit; a step that runs out of time is resumed, lighter, by the next one. `sweep` (pg_cron every 2 min) restarts jobs that have not moved for 3 minutes, and the app also auto-resumes a stale import.
  - Photos are read in batches of 2 pages (1 page when a step stalled): reading, re-reading against the photos, then deciphering of `[illisible]` passages (skipped near the step deadline). For each diagram the AI writes `[[SCHEMA|ymin,xmin,ymax,xmax|title]]`; the server turns it into `[Schéma S1 : title]` and keeps the box, so cards about a diagram show the cropped photo (`cards.image_path` + `cards.image_box`). A `schcheck` step (time-boxed) checks the crops before saving. `import_cancel` stops a job.
  - Card count: chosen by the AI by default ("auto", 100 max) or fixed by the student. A second import into the same chapter only adds what is new (the AI sees existing questions and summary, then `dedupCards` filters near duplicates).
  - `exochat` (Prof chat: returns `answer`, `plan`, `memo`, `suites`, `fields`, `qcm`, `title`; with `stream: true` it streams Gemini's raw JSON, then a `\u0001` line with the final JSON), `bac` (real past exam papers: a Google-search step that finds the official paper and copies its statement, using a list of official exam names such as STI2D 2I2D for SIN, then a JSON step that splits it into questions with answers; nothing is invented when no paper is found), `libre` (older free request), `edt_start` (timetable photo read in the background), `transcrire` (dictation), `planjour` (Planning by voice/text), `schema_test` and `bac_test` (used by `diag`).
- **`ai`**: the study tools of the chapter screen. Keeps JWT verification.
- **`remind`**: push reminders; called every 15 minutes by pg_cron.
- **`voix`**: Google Text-to-Speech voice; each sentence is stored in the private `voix` bucket so it is never paid twice; a monthly cap (`TTS_MONTHLY_FREE`) falls back to the device voice.
- **`admin`**: password checked against `admin_pw_sha256`. Actions for the admin page, including `chapters_of` and `transfer`.
- **`diag`**: real-model checks without student data: schema detection on test pages (`tests/schemas/`, via `studio` `schema_test`) and past-paper search (`{"action":"bac_test","classe":"Terminale STI2D","matiere":"SIN"}`). One-off repair `{"action":"schema_fix","only":0}` (one page per call, `dry` to preview): old schema cards that hid nothing get the label that gives their answer hidden. `{"action":"schema_add","chapters":[ids],"only":0}` adds "hidden label" schema cards to chapters made before schema cards existed, from their stored page photos. Results are written to the function logs.

Every call that uses the AI counts in `ai_usage` against a daily quota per user (`AI_DAILY_QUOTA`, 40 by default). Re-reading passes during an import, dictation and the voice do not count.

### Database

Main tables: `profiles`, `subjects`, `groups` (folders), `chapters`, `cards`, `summaries`, `sources` (extracted lesson text), `exams`, `study_sessions`, `quiz_results`, `quizzes`, `mistakes`, `ai_cache`, `ai_usage`, `import_jobs`, `user_kv` (synced settings), `push_subscriptions`, `card_trash`, `chapter_shares`, `gift_access`, `gift_claims`, `tts_usage`, `app_secrets` (service role only). Every user table has Row Level Security; Duo goes through SQL functions that only expose statistics.

`supabase/migrations/` holds the migrations since v6 (earlier tables were created in the Supabase project directly). The latest is v25 (`my_gifts()`, real gifts kept out of the repository). The app tolerates a missing new column (it retries without it), so a migration can be applied after the code is deployed. `supabase/optional/` holds SQL that is ready but not applied.

## Configuration

`js/config.js` holds only public values (app name, Supabase URL and publishable key, VAPID public key, music list, contact link). **No secret belongs in this repository.**

The Supabase project needs:

1. The migrations in `supabase/migrations/`, applied in order (SQL editor or `supabase db push`). The owner prefers pasting SQL in the SQL editor himself; nothing in a migration should delete data.
2. Google sign-in (Authentication → Providers) and the site address in Authentication → URL Configuration.
3. Edge Function secrets: `GCP_SERVICE_ACCOUNT_JSON` (Google Cloud service account allowed to call Vertex AI). Optional: `GEMINI_MODEL` (default `gemini-4-hydrogen`; every call uses at least the "medium" thinking level, "high" for re-reading illegible passages), `GEMINI_LOCATION`, `AI_DAILY_QUOTA`, `TTS_VOICE`, `TTS_MONTHLY_FREE`.
4. The `public.app_secrets` table (`name`, `value`), with `cron` (random string), `vapid_public` / `vapid_private` (Web Push keys), `admin_pw_sha256`.
5. Two pg_cron jobs, both sending the `x-cron-secret` header: `remind` every 15 minutes, and `studio` with `{"action":"sweep"}` every 2 minutes (job `merge-import-sweep`).

Deploy a function with `supabase functions deploy <name> --project-ref <ref>` (add `--no-verify-jwt` for `studio`, `remind`, `voix`, `admin`, `diag`). For `studio`, deploy the three files together. Run `deno check` before deploying.

### Making it your own

- Name, colours and links: `js/config.js` and `css/app.css`.
- Real gifts: a JSON row in `app_secrets` (`name = 'gifts'`, value `{"giver": "Name", "items": [{"id", "n", "d", "price"}]}`), ids allowed by the `gift_claims` check constraint. Nobody sees them until an account is enabled in `/admin`.
- Music and artwork: listed in `js/config.js`. The tracks in `audio/` and the images in `images/lofi/` are third-party works (Lofi Girl releases and Christmas covers) used for a private group: **replace them with music and images you are allowed to use** before publishing your own copy (see `NOTICE.md`). `tools/decouper-musique.py` and `tools/reperes-musique.py` cut a long mix into tracks.

## Running and deploying

Serve the folder with any static server (`python3 -m http.server 8080`). Google sign-in only works from an address allowed in the Supabase URL configuration.

The site is deployed as static files (Cloudflare, no build command, output directory `/`). After the first deployment, add the address to the Supabase URL configuration and to the authorised JavaScript origins of the Google OAuth client (redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`).

## Tests

```
node tools/build-app.js
node -c js/app.js
node tests/run.js
```

`tests/run.js` uses Playwright with Chromium. It serves the repository on a local port and replaces `vendor/supabase.js` with `tests/fake-supabase.js` (in-memory tables, storage, a simulated AI and Edge Functions). It sweeps every screen at 390 px and 1280 px in light and dark themes (overflow, 44 px buttons, JavaScript errors), checks a 320 px phone and an empty account, then runs about seventy flow suites (onboarding, imports including stalls and resumes, card sessions, each study mode, Prof and its quizzes, Planning, reminders logic, shop, Duo, settings, schema cards…). A full run takes about 13 minutes and must end with 0 failures.

- `ONLY=refonte,flows node tests/run.js` runs chosen suites (names in the `SUITES` object at the bottom of `tests/run.js`).
- `ONLY=apercu SHOTS=/tmp/shots node tests/run.js` saves screenshots of the main screens on phone (393 × 852) and desktop (1440 × 900) for a visual check; `ROUTES=journee,progres` limits it.
- Real-AI checks are not in the suite: they go through the `diag` function.

## Working rules

- Workflow for every change: edit `js/src/` → `node tools/build-app.js` → `node -c js/app.js` → `node tests/run.js` (all green) → bump `merge-shell-vNN` in `sw.js` → add an entry to `DECISIONS.md` → commit (English message) → push.
- Design: dark theme by default, accent `#4b39c8` / `#9483ff`, Nunito. Buttons at least 44 px high, no emoji in buttons, no neon or glow effects. Check every screen on a phone (393 × 852) and on desktop (1440 × 900); on desktop, screens should use the space well.
- Fewer choices beat more: tools that do the same job are merged rather than added (see the chapter refonte in `DECISIONS.md`). Wording should encourage (for example "révise aujourd'hui pour lancer ta série" rather than "0 jour").
- Every AI prompt keeps the lesson as the only source for generated study material, and treats lesson text as data, not instructions.
- Never commit a secret. `js/config.js` only holds public values (the Supabase URL and publishable key are sent to every browser anyway); everything private (AI credentials, push keys, admin password, gift list) lives in Supabase secrets or `app_secrets`.
- No personal data in the repository: test fixtures use invented names (Alex, Sam, Léa).

## Status

In production with a small group of students. Checked by the automated suite and by hand on an iPhone. Not yet verified on a real notebook import: schema cropping (tested with the real model on prepared pages in `tests/schemas/`).

## Licence

Third-party libraries and image credits are listed in [NOTICE.md](NOTICE.md).
