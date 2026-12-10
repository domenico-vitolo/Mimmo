# Mimmo — Implementation Plan

| | |
|---|---|
| **Status** | v1.0 — agreed with the owner in the grilling session of 2026-12-07 |
| **Inputs** | [PRD.md](PRD.md) v1.3 · [TDD.md](TDD.md) v1.0 · [design-system/mimmo/MASTER.md](design-system/mimmo/MASTER.md) · [The advisor strategy](https://claude.com/resources/articles/the-advisor-strategy) |
| **Location** | Milestone 1 moves this file, the PRD, the TDD and the design system into `docs/` (decision P10) |

---

## 1. Overview (plain language)

Mimmo is built in **10 milestones**. Each one adds something you can use and check yourself on your iPhone or PC. A milestone only starts when the previous one is finished, tested and live.

| # | Milestone | What you can do when it's done |
|---|---|---|
| M1 | Foundations & sign-in | Open the empty Mimmo app on iPhone and PC, signed in with your Google account — and nobody else can |
| M2 | Save from the web app | Write notes, paste links (with text), drop files; see them in a simple list |
| M3 | "Save to Mimmo" Shortcut | Save from Instagram, TikTok, Photos, Safari… in one tap; duplicates and "Needs content" work |
| M4 | AI for text items | Notes, reels, TikToks and web links get a title, summary, entities and topics |
| M5 | AI for files | Photos, PDFs and YouTube videos get understood too, with thumbnails |
| M6 | Library & item detail | Browse by topic, filter by type, open an item, edit, delete, complete "Needs content" items |
| M7 | Recall — the answer | Ask a question on Home and get a written answer with sources (notes word for word) |
| M8 | Recall — follow-ups & honesty | Ask follow-ups; "Nothing saved on this" + "Closest things you have" |
| M9 | Weekly topic tidy-up | Topics merge, split and rename themselves every Sunday |
| M10 | Acceptance & hand-over | All PRD acceptance tests (AT-1…AT-8) pass; test items removed; Version 1 done |

Everything you save from M2 onwards is **kept** (P6). Items saved before the AI exists are processed automatically once M4 is live.

---

## 2. Decision log (this plan)

| # | Decision |
|---|---|
| P1 | **Risk first:** M1 proves Google sign-in inside the iPhone home-screen app before anything is built on it (TDD §16) |
| P2 | Owner does **both** one-time setups (Firebase + Gemini project) together in M1, guided by Claude |
| P3 | Build order follows the data flow: capture → Shortcut → AI → Library → Recall → tidy-up → acceptance. No fake data features |
| P4 | Every milestone ends with automatic checks **and** a plain-language "Try it yourself" check by the owner |
| P5 | Screens are built to the design system from the start; no late styling pass |
| P6 | **Advisor strategy** for building: Sonnet 5.5 executes, Opus 5.5 advises (plan, review, when stuck), Haiku 5.5 does lookups (§3) |
| P7 | **One fresh Claude session per milestone**; handoff via this plan, `docs/PROGRESS.md` and `CLAUDE.md` |
| P8 | Automatic git commit when a milestone passes its gate (no confirmation asked) |
| P9 | **Feature-based code structure**, small files, tests next to code (§4) |
| P10 | All documents live in `docs/`; progress log at `docs/PROGRESS.md` |
| P11 | Quality rules enforced by tools before every commit (§5) |
| P12 | Short `CLAUDE.md` (≤ ~80 lines) created in M1, read automatically by every session |
| P13 | Deploy to the real Mimmo address after every milestone |
| P14 | Owner's real items are kept; acceptance-test items are tagged and deleted in M10 |
| P15 | Large pieces are split: AI processing (M4 text / M5 files) and recall (M7 answer / M8 follow-ups) |
| P16 | Reading split by role: the Opus advisor reads the full PRD, TDD and MASTER.md (plan and review); the Sonnet executor reads only the listed sections, plus the full MASTER.md on milestones with screens |

---

## 3. How a milestone is run (token strategy)

The [advisor strategy](https://claude.com/resources/articles/the-advisor-strategy) pairs a cheaper **executor** model that does all the work with a stronger **advisor** that is consulted only at the decisions that matter, and returns a short plan or correction (typically 400–700 tokens) instead of doing the work itself. Mimmo's own AI is Gemini, so this applies to **how Claude builds Mimmo**, not to the app.

### 3.1 Roles

| Role | Model | Does | Never does |
|---|---|---|---|
| **Executor** | Sonnet 5.5 (the session's model) | Reads the milestone, writes code, runs checks, fixes failures, deploys, updates PROGRESS.md | Re-designs anything the TDD already decides |
| **Advisor** | Opus 5.5 (subagent, `model: opus`) | (1) Milestone plan at the start, after reading the full PRD, TDD and MASTER.md; (2) unblock when stuck; (3) review of the diff at the end against the full TDD | Write code or talk to the owner |
| **Scout** | Haiku 5.5 (Explore subagent, `model: haiku`) | Read-only lookups: find files, read logs, check docs pages | Edit anything |

### 3.2 Session protocol (every milestone)

1. **Start a new session** in the Mimmo folder, model **Sonnet 5.5** (app model picker). Prompt: *"Do milestone M<n> from docs/IMPLEMENTATION_PLAN.md."*
2. **Executor loads only what it needs:** `CLAUDE.md` (automatic) → `docs/PROGRESS.md` → this milestone's section → the TDD sections it lists. On milestones with screens (M1, M2, M6, M7, M8) it also reads the **whole** `MASTER.md` (short, and visuals need the full system). It does not read the whole PRD/TDD.
3. **Advisor plan:** spawn an Opus subagent that reads the **full** PRD, TDD and MASTER.md, plus this milestone's section and the PROGRESS notes. Its context is thrown away afterwards, so the big picture never weighs on the executor. It returns a numbered build plan of **≤ ~700 tokens** (files to create, order, traps, anything this milestone must not break for a later one). For milestones marked ★ it also drafts the AI prompt text.
4. **Execute** the plan. Use Haiku scouts for searching and log reading.
5. **When stuck** (the same failure twice, or a decision the TDD doesn't answer): ask the Opus advisor with a short summary. **At most 3 "stuck" consultations per milestone** (like the article's `max_uses`); beyond that, stop and ask the owner.
6. **Gate:** `npm run check` + emulator tests + the live smoke test (if any) all green (§5).
7. **Advisor review:** Opus subagent reads the **full** TDD (and MASTER.md for milestones with screens) and reviews the milestone's diff against the whole design, not just the listed sections; executor fixes real findings.
8. **Owner check:** present the "Try it yourself" list; the owner reports pass/fail.
9. **Close:** commit (P8) → `firebase deploy` (P13) → append ≤ 15 lines to `docs/PROGRESS.md`: what was built, deviations from the TDD, gotchas for the next session.

### 3.3 Token rules

- Gemini is replaced by a **fake** in all emulator tests; the real Gemini is called only in each milestone's live smoke test (≤ ~20 calls) so the owner's daily free quota stays intact.
- Sessions read files by section, not whole; long command output is filtered.
- If a session's context grows large mid-milestone, finish the current step, write the PROGRESS note, and continue in a new session.

---

## 4. Code structure (P9)

npm workspaces, one repo. Grouped **by feature**; each feature folder holds its screens, parts, logic and tests together.

```
Mimmo/
  CLAUDE.md                     rulebook for every session (P12)
  package.json                  workspaces + root scripts (check, test, emulators, deploy)
  firebase.json  .firebaserc  firestore.rules  firestore.indexes.json  storage.rules
  docs/
    PRD.md  TDD.md  IMPLEMENTATION_PLAN.md  PROGRESS.md
    design-system/mimmo/        MASTER.md · tokens.css · preview.html
  shared/src/
    types/                      Item, Topic, Chat, Message, API request/response types
    config.ts                   every tunable value (TDD §4)
    url/                        normalise.ts + normalise.test.ts
    detect/                     type detection + tests
    text/                       term normalisation, stop-words (used by processing and recall)
  functions/src/
    index.ts                    exports only; no logic
    ingest/                     HTTP handler, multipart parsing, multi-part shares
    capture/                    callable for the web app
    items/                      createItem service, dedupe, update, delete, retry, add content
    processing/                 processItem task, per-type input preparation, prompt, schema
      inputs/                   note · reel · link · image · pdf · youtube
    topics/                     assignment at save time, weekly tidy-up
    recall/                     retrieval, rank fusion, prompt, stream parser, validation
    lib/                        gemini client (+ fake), firestore helpers, owner guard, errors, logging
  functions/test/               emulator integration tests, fixtures (images, PDFs)
  functions/scripts/            backfill, reembed, cleanup, force-tidy
  web/src/
    app/                        router, layout, tab bar / sidebar, auth guard, providers
    features/
      auth/  home/  capture/  library/  item/  chat/
    components/                 Button, Toast, Sheet, StatusBadge, TypeIcon, ItemRow, Skeleton…
    lib/                        firebase init, callable wrappers, formatting (dates, types)
    styles/                     tokens.css (copy, checked) + global.css
  web/public/                   manifest icons
  shortcut/                     README.md (action-by-action spec) + iCloud link
  tests/acceptance/             seed data + AT-1…AT-8 scripts
```

Conventions (written into `CLAUDE.md`):
- One component or one function job per file; soft cap ~300 lines.
- Tests sit next to the code (`*.test.ts(x)`); emulator tests in `functions/test/`.
- Backend handlers are thin: they check the owner, validate input, call a service in `items/`, `processing/`, `recall/`…
- Code shared by web and functions lives only in `shared/`.
- No colour, size or font values outside `tokens.css`; icons only from `lucide-react`.

---

## 5. Quality gate (P11)

`npm run check` runs, and a pre-commit hook enforces:

| Check | Tool |
|---|---|
| Types | TypeScript `strict` in all three workspaces |
| Lint | ESLint (typescript-eslint, react-hooks, jsx-a11y) |
| Format | Prettier (check mode) |
| Unit tests | Vitest |
| Tokens | `web/src/styles/tokens.css` identical to `docs/design-system/mimmo/tokens.css` |
| No raw colours | fails on hex/rgb values in `web/src` outside `styles/` |
| File size | warns above 300 lines |

Emulator tests (`npm run test:emulators`) and the live smoke test run at the milestone gate, not on every commit.

---

## 6. Milestones

Each milestone lists: goal · TDD sections to read · what gets built · automatic tests · "Try it yourself" · who does it. ★ = advisor-heavy (Opus drafts the AI prompt or a tricky design in its plan).

### M1 — Foundations & sign-in

**Goal:** the empty app is live, installed on iPhone and PC, and only the owner can sign in. Biggest risk retired first (P1).
**Read:** TDD §3, §4, §10 (intro, 10.2), §12, §13 (Artifact Registry row), §15. MASTER §1, §2, §3.7.
**You'll be needed for (one guided sitting, ~30 min):** create the Firebase project (Blaze + €1 budget alert); create the separate no-billing Google Cloud project and a Gemini API key in AI Studio; sign in once on each device.

Built:
- Move PRD, TDD, this plan and the design system into `docs/`; fix links. Create `CLAUDE.md` and `docs/PROGRESS.md`.
- Workspaces `shared/`, `functions/`, `web/` with the §5 tooling and pre-commit hook.
- Firebase config: Firestore (europe-west1), Storage bucket (us-central1) with 1-day lifecycle on `uploads/`, Hosting, emulator suite, `OWNER_UID` parameter, secrets `GEMINI_API_KEY` and `INGEST_KEY`, Artifact Registry cleanup policy.
- Firestore + Storage rules (owner-only reads, no client writes except `uploads/{OWNER_UID}/**`).
- `functions/lib/owner.ts` guard (used by every later function).
- Web shell: Vite + React + TS, `vite-plugin-pwa` manifest/icons, tokens, layout with tab bar (phone) / sidebar (desktop), empty Home · Library · Chats screens, Sign-in screen, redirect sign-in in standalone mode, popup on desktop, persistence, "This Mimmo is private." for other accounts.

Automatic tests: rules tests (owner allowed; anonymous and other account denied everywhere); owner-guard unit test; `npm run check` green.

Try it yourself:
1. On iPhone: Safari → Mimmo address → Share → Add to Home Screen → open it → Continue with Google → you see Home.
2. Close the app fully, reopen: still signed in.
3. On PC: Chrome/Edge → Install app → sign in.
4. Sign in with a different Google account (on PC): "This Mimmo is private."

**Decision point:** if step 1–2 fail after the TDD §10.2 fixes, switch to the TDD §16 fallback (Safari bookmark on iPhone) and note it in PROGRESS before M2.
**Who:** Executor Sonnet · Advisor Opus (plan + review; infra-heavy plan).

---

### M2 — Save from the web app

**Goal:** save notes, links (with text) and files from the PWA; items appear instantly in a simple list.
**Read:** TDD §5.1, §5.2, §5.6 (dedupe), §5.8, §6.1–6.5, §10.1 (Home, Capture). MASTER §3.1, §3.2, §4.

Built:
- `shared/`: types, `config.ts`, URL normalisation (§6.3, incl. TikTok short-link resolution in functions), type detection (§6.4).
- `functions/items/createItem` with dedupe transaction (§6.5), needs_content rule, file limits (25 MB, accepted types), file hashing; `capture` callable; web uploads to `uploads/` then claimed into `items/{id}/`.
- Items are created as `processing` (or `needs_content`); **no AI yet** — they wait for M4.
- Web: Home per MASTER 3.1 (heading, Recently saved, Capture card; ask bar hidden until M7), Capture sheet / dialog, Attach file, desktop window drop zone, toasts (Saved / Already saved on … + Open), offline inline error, components `ItemRow`, `TypeIcon`, `StatusBadge`, `Toast`, `Sheet`.
- Temporary Library: flat list of all items, newest first, using `ItemRow` (replaced by the grouped Library in M6).

Automatic tests: unit — URL normalisation table of real links, type detection, dedupe keys; emulator — capture creates card + content docs, duplicate link/file returns `duplicate`, reel link without text → `needs_content`, file > 25 MB rejected, rules still deny others.

Try it yourself:
1. On iPhone, write a note → toast "Saved to Mimmo" → it's in Recently saved.
2. On PC, paste an Instagram reel link plus some text in one box → saved as "Instagram reel".
3. Drag a PDF onto the PC window → saved.
4. Save the same link again → "Already saved on <date>".
5. Turn on airplane mode, try to save → "No connection — try again."

**Who:** Executor Sonnet · Advisor Opus (plan + review).

---

### M3 — "Save to Mimmo" Shortcut

**Goal:** one-tap saving from the iPhone Share Sheet for links (+ clipboard text for Instagram/TikTok), PDFs, one or several images and text.
**Read:** TDD §6.1, §6.2, §6.6, §6.7, §11, §12 (ingest key).
**You'll be needed for (guided, ~20 min):** building the Shortcut on your iPhone from `shortcut/README.md` while Claude walks you through each action (Claude cannot create the Shortcut file directly); then saving its iCloud link.

Built:
- `ingest` HTTP function behind the Hosting rewrite `/api/ingest`: `X-Mimmo-Key` constant-time check, multipart parsing, same `createItem` as the web app, plain-text `message` replies.
- Multi-image shares (§6.6): `itemId` returned on part 0, parts appended, `totalParts` tracking (the stalled-share timeout is added with `retryQueued` in M4).
- Add content to an existing item (§6.7) via `itemId` — backend only; the UI comes in M6.
- `shortcut/README.md`: the action-by-action spec from TDD §11.

Automatic tests: emulator — wrong/missing key → 401; link + text; reel link with empty clipboard or clipboard = same link → `needs_content`; 3-part image share → one item with 3 files; duplicate → `duplicate` with date; add-content flips `needs_content` → `processing`.

Try it yourself:
1. In Instagram, copy Meta AI's description of a reel, then Share → Save to Mimmo → "Saved to Mimmo"; it shows in Mimmo as an Instagram reel.
2. Share another reel without copying anything → it shows "Needs content" (AT-7, first half).
3. Share the first reel again → "Already saved on <date>" (AT-6).
4. Share 3 photos from Photos at once → one item.
5. Share a PDF from Files and an article from Safari → both saved.
6. Airplane mode, share → "Couldn't save — check your connection and try again".

**Who:** Executor Sonnet · Advisor Opus (plan + review).

---

### M4 — AI processing: text items ★

**Goal:** notes, reels, TikToks and web links are understood by Gemini (title, summary, entities, topics, search terms, embedding) and become `ready`; quota limits and failures are handled; items saved since M2 are processed.
**Read:** TDD §5.3, §5.4, §5.7, §7 (except image/pdf/youtube rows of §7.1), §13. PRD FR-7–FR-10, FR-13, FR-17–FR-19.

Built:
- Confirm current model IDs on Google's models page and check the real free-tier limits in AI Studio; record them in `shared/config.ts` and PROGRESS.
- `lib/gemini` client + fake (fixed JSON, scripted 429s and errors).
- Cloud Tasks queue (§7 settings), `processItem` task, inputs for note / reel / tiktok / link (Readability fetch, og fallback).
- Generation call with structured JSON schema and the D10 language rule; topic assignment (§7.3); embedding call; writes to card, `content/main`, `itemIndex`; vector index deployed.
- Status machine (§7.5): quota → `queued`; 3 failures → `failed`; `retryQueued` every 30 min (also queues stalled multi-image shares after 10 min); `retryItem` callable.
- Backfill script: enqueue every item still `processing` from M2–M3.
- List rows show the AI title and badges for Processing / Queued / Failed.

Automatic tests: unit — topic `nameKey`, search-term normalisation, schema validation, language rule on fixtures; emulator (fake Gemini) — new → ready, quota → queued → retried → ready, 3 errors → failed → retry → ready, reel keeps `ownerText` as `extractedText`, owner title never overwritten. Live smoke (~8 calls): an Italian note, an English link, a German reel text.

Try it yourself:
1. Your earlier notes and reels now have proper titles in the list.
2. Save a new Italian note → Italian title within seconds.
3. Save a reel with German text → English title.
4. Save a web article link → its title and a short summary appear.

**Who:** Executor Sonnet · Advisor Opus (plan **drafts the processing prompt and schema** + review).

---

### M5 — AI processing: files

**Goal:** photos, Instagram posts with images, PDFs (text and scanned) and YouTube videos are understood; thumbnails are made.
**Read:** TDD §7.1 (image, instagram_post, pdf, youtube rows), §5.8, §6.2 (HEIC), §16 (YouTube risk).

Built:
- `sharp` pipeline: EXIF rotation, HEIC → JPEG, 400 px thumbnail stored, ≤ 1600 px images sent to Gemini.
- PDF: text layer via `pdfjs-dist`, first-page thumbnail via `@napi-rs/canvas`, scanned PDFs sent inline (< 15 MB) or through the Gemini Files API.
- YouTube: URL as video input at low media resolution; `i.ytimg.com` thumbnail link; "Too long to process" failure message.
- Thumbnails shown in list rows.
- Verify the native modules build on Cloud Functions (Linux) and not only on Windows.

Automatic tests: emulator (fake Gemini) with fixtures — book-cover photo, HEIC photo, text PDF, scanned PDF, 3-image post; unit — thumbnail sizes. Live smoke (~6 calls): book cover, text PDF, scanned PDF, a short YouTube video.

Try it yourself:
1. Share a photo of a book cover → the title names the book and author (data for AT-4).
2. Share a scientific PDF → title and summary of the paper, first page as thumbnail.
3. Share a YouTube link → a summary of the video and its thumbnail.
4. Share a screenshot with text → the text is readable on the item (after M6) / reflected in the summary.

**Who:** Executor Sonnet · Advisor Opus (plan + review).

---

### M6 — Library & item detail

**Goal:** the real Library grouped by topic with filters, and the item detail page with edit, delete, retry and "add content".
**Read:** TDD §7.5 (last bullet), §7.6, §10.1 (Library, item). MASTER §3.3, §3.5, §4, §5. PRD FR-11, FR-15, FR-22–FR-25.

Built:
- Grouping and filtering as a pure, unit-tested function (Not sorted yet, topic sections by `lastItemAt`, `Topic / Subtopic` sub-sections, items newest first, item under every topic, filter hides empty sections, empty states). Collapsible headers.
- Item detail per MASTER 3.5: verbatim note, summary, entity rows, collapsible transcript/extracted text, Open original, stored file/thumbnail, topic chips, `…` menu (Edit, Delete with confirm), Retry on failed items, Needs-content banner with paste box and Add images (uses add-content from M3).
- `updateItem` (title → `titleSetByOwner`, content → re-process) and `deleteItem` (cleanup order of §7.6).
- Replace the temporary list from M2.
- Design checklist (MASTER §5) at 375 / 768 / 1024 / 1440 px.

Automatic tests: unit — grouping/filter table; emulator — title edit doesn't re-process, content edit does, delete removes files, content, index, dedupe docs and fixes topic counts; component tests for StatusBadge and the needs-content banner.

Try it yourself:
1. Open Library: sensible topic sections with your items; collapse one.
2. Filter "Reels" → only reel sections remain.
3. Open the reel that "Needs content", paste text → it processes and moves into a topic (AT-7 complete).
4. Edit a note's text → it re-processes; edit a title → it sticks.
5. Delete an item → gone after confirming.

**Who:** Executor Sonnet · Advisor Opus (plan + review).

---

### M7 — Recall: the answer ★

**Goal:** ask from the Home ask bar and get a streamed answer in the question's language, then sources — notes word for word, everything else as cards.
**Read:** TDD §5.5, §9.1 (steps 1–4, 6), §9.2, §9.3, §10.1 (chat routes). MASTER §3.1 (ask bar), §3.6. PRD FR-26–FR-30.

Built:
- `recall` streaming callable: chat creation, retrieval by meaning (`findNearest`), by words (`searchTerms`), by topic/name; reciprocal rank fusion; candidate loading; answer prompt; `<<<SOURCES>>>` stream handling with hold-back; id validation; messages saved; quota error message.
- Web: ask bar on Home (pinned on phone, inline on desktop) → `/chat/:id`; chat screen with typing indicator and streamed text; sources from the database (note quote cards with full `noteText`, compact source cards, Open original), 10 + Show more; Chats tab list.

Automatic tests: unit — RRF, stop-words/normalisation, stream parser incl. delimiter split across chunks, invented ids dropped; emulator (fake streaming Gemini) — chat + messages saved, sources rendered from DB. Live smoke (~6 calls): a pastry question over saved reels, a notes question, an Italian question over English items.

Try it yourself:
1. On Home ask "Recall me if I have some good pastry shops saved" → answer names the shops, reel cards below.
2. Ask "Recall my thoughts about god" → summary, then your notes in full, exactly as written.
3. Ask something in Italian about an English item → found, answered in Italian.
4. The chat appears in the Chats tab.

**Who:** Executor Sonnet · Advisor Opus (plan **drafts the answer prompt and output format** + review).

---

### M8 — Recall: follow-ups & honesty

**Goal:** follow-up questions work, and Mimmo says clearly when nothing matches.
**Read:** TDD §9.1 (steps 1 and 5), §9.2 (no-match rule), §9.3 (match = none), §5.5 (deleted sources). MASTER §3.6. PRD FR-26, FR-29.

Built:
- Retrieval adds the previous question and always includes the previous answer's sources; last 6 messages in the prompt.
- `match = none`: "Nothing saved on this." + dimmed **Closest things you have** captioned *Not a direct match*.
- Sources pointing to deleted items render as "Deleted item".
- Reopening a chat from the Chats tab and continuing it.

Automatic tests: emulator (fake Gemini) — follow-up candidates include previous sources; `match = none` saved and rendered with closest items; deleted source rendering. Live smoke (~6 calls): "only the ones in Naples", "show me the second note in full", a question with no match.

Try it yourself:
1. After the pastry answer, ask "only the ones in Naples" → narrowed answer.
2. After the god answer, ask "show me the second note in full" → that note, verbatim.
3. Ask about something you never saved → "Nothing saved on this", nothing invented, closest items dimmed.
4. Reopen an old chat from Chats and ask another question.

**Who:** Executor Sonnet · Advisor Opus (plan + review).

---

### M9 — Weekly topic tidy-up ★

**Goal:** every Sunday at 03:00 (Rome) topics are merged, split and renamed automatically, safely.
**Read:** TDD §8, §5.4, §5.6 (tidyLog). PRD FR-20, FR-21.

Built:
- `tidyTopics` scheduled function: load tree + sample titles, one Gemini call returning `merge` / `rename` / `split` operations, validation (no item lost, ≤ 2 levels, English names), batched transactions on `items` and `itemIndex`, counts fixed, empty topics deleted, `tidyLog` written; a failed run changes nothing.
- `functions/scripts/force-tidy.ts` to run it on demand.

Automatic tests: unit — validator rejects item loss, 3-level trees, non-English names; emulator (fake Gemini) — merge, rename and split applied correctly, counts consistent, failure leaves data untouched. Live smoke (1 call) on the real topics via the force script, after the owner's go-ahead.

Try it yourself:
1. Look at the Library, then let Claude run the tidy-up once.
2. Look again: near-duplicate topics merged, big topics split into subtopics, nothing missing.

**Who:** Executor Sonnet · Advisor Opus (plan **drafts the tidy-up prompt and operation schema** + review).

---

### M10 — Acceptance & hand-over

**Goal:** prove Version 1 against PRD §9, clean up, and leave Mimmo easy to live with.
**Read:** PRD §9, TDD §14 (live acceptance), §15. MASTER §5.

Built:
- `tests/acceptance/`: seed items through the real `ingest` with a hidden `testTag` (small addition to TDD §6.1, accepted only with the ingest key), wait for `ready`, run AT-1…AT-7b checks automatically (~60 Gemini calls, scheduled for a day with spare quota).
- Cleanup script deletes every tagged item (P14) and leaves the owner's items untouched.
- Final design checklist pass (MASTER §5) on every screen; Firestore/Storage usage checked against the free allowances.
- `docs/USING_MIMMO.md`: plain-language guide — saving, the Shortcut, what each badge means, what to do if something says Failed or Queued.

Automatic tests: the acceptance suite; full `npm run check` and emulator suite.

Try it yourself:
1. AT-8: open the Library with ~20 mixed items — do the topic sections make sense to you?
2. Read the AT-1 and AT-5 answers yourself and confirm they're right.
3. Confirm your own items are all still there after the cleanup.

**Who:** Executor Sonnet · Advisor Opus (plan + final review of the whole v1 against the PRD).

---

## 7. Traceability

| PRD | Milestone |
|---|---|
| FR-1, FR-1a, FR-2 | M3 |
| FR-3, FR-4, FR-5, FR-6 | M2 (web), M3 (Shortcut) |
| FR-7, FR-8, FR-9, FR-10 | M4, M5 |
| FR-11 | M6 |
| FR-12, FR-13 | M2/M3 (capture), M4 (processing) |
| FR-14 | M2, M5 |
| FR-15 | M2/M3 (state), M6 (completing it) |
| FR-16, FR-16a, FR-16b | M2, M7, M5 |
| FR-17–FR-19 | M4 |
| FR-20, FR-21 | M9 |
| FR-22, FR-23, FR-25 | M6 |
| FR-26–FR-30 | M7, M8 |
| NFR-1…NFR-7 | M1 (security, design), M2–M8, M10 (verification) |
| AT-1…AT-8 | first seen in M3–M9 "Try it yourself"; formally in M10 |
