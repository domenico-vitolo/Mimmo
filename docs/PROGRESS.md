# Mimmo — Progress log

Each milestone appends ≤ 15 lines: what was built, deviations from the TDD, gotchas for the next session.

## M1 — Foundations & sign-in (2026-12-07/08) — live at https://<project-id>.web.app

- Owner check 1–7 passed (iPhone home-screen app: redirect sign-in works and survives a full close;
  PC install; stranger sees "private"). TDD §16 fallback NOT needed. Project id in `.firebaserc`, Blaze.

- Built: docs moved to `docs/`; npm workspaces `shared/ functions/ web/`; quality gate (`npm run check`
  + pre-commit hook via `core.hooksPath=.githooks`); rules templates in `rules/` + 11 emulator rules
  tests; `requireOwner` guard; owner-only `ping` callable; web shell (sign-in, Home/Library/Chats,
  tab bar / sidebar, PWA manifest + icons, redirect in standalone / popup on desktop, IndexedDB persistence).
- Deviations: extra `ping` callable (proves functions deploy + region in M1). Owner uid is also
  injected into the web build (client shows "This Mimmo is private."); rules still enforce it.
  Sign out lives only in the desktop sidebar — MASTER has no phone sign-out design yet (ask owner).
- Toolchain: Node 26 locally (functions run on Node 22), Java 21 for emulators, ESLint pinned to 9
  (jsx-a11y doesn't support 10), TypeScript 6 (no `baseUrl`), Vitest 5 `projects`.
- Gotchas: ESM imports run before the importing file's body — `setGlobalOptions` must be in a
  side-effect module imported first, or functions land in us-central1. Local sign-in must use
  http://127.0.0.1:5173, not localhost (cross-site storage breaks the emulator redirect).
  Popups are blocked in the in-app browser pane, so it tests the redirect path.
- First deploy order (uid exists only after a live sign-in; `/__/auth/handler` only after Hosting):
  `firebase deploy --only hosting` → owner signs in, sees "private" → copy uid (Console → Auth →
  Users) into `functions/.env` → `npm run deploy` → `firebase functions:artifacts:setpolicy`.
  OAuth client needs redirect URI `https://<id>.web.app/__/auth/handler`. Uploads lifecycle:
  `storage.lifecycle.json` (applied in Cloud Console). Emulators always run `--project demo-mimmo`.
- Setup done: secrets INGEST_KEY + GEMINI_API_KEY (key from separate no-billing project "Mimmo AI",
  free tier, verified with a models-list call); uploads/ 1-day lifecycle; €1 budget; image cleanup 1 day.
- Owner decision 2026-12-08: no Sign out on phone in v1 (desktop sidebar only); add in a later version. Read a secret: `firebase functions:secrets:access`.

## M2 — Save from the web app (2026-12-08)

- Built: shared types/config, URL normalisation (§6.3), type detection (§6.4), "Already saved on 3 Dec" copy;
  `createItem` (dedupe transaction, needs_content, 25 MB/type limits, SHA-256, uploads claimed into
  `items/{id}/`) behind the `capture` callable; Home (Recently saved, Capture card), Capture sheet (`/?capture`),
  toasts, desktop drop zone, offline error, ItemRow/TypeIcon/StatusBadge/Toast/Sheet; flat temporary Library;
  minimal `/item/:id` page (M6 replaces it). 76 unit + 25 emulator tests.
- Deviations: HEIC→JPEG conversion deferred to M5 (Gemini reads HEIC). `ItemFile.name` added (row title until AI).
  lucide 1.x has no brand icons → `SquarePlay` for YouTube. Bare instagram/tiktok/youtube links (no https://)
  are recognised. PDF/photo saves keep all text (links included) as `ownerText`. Storage rule now `<=` 25 MB.
  Advisor plan step done by the session itself (it was already Opus); advisor review ran as a subagent.
- **M4 must backfill:** saved items wait as `processing` with nothing enqueued — scan `status == processing` once.
- M3 notes: `createItem` takes Storage paths only; ingest needs a buffer file source, and §6.6 multi-part needs the
  dedupe "check-or-claim" split out of the create transaction (also check dedupe before copying files).
- Gotcha: the web client splits attachments: photos together = one item, each PDF its own item (text goes with the first).
- Owner test fix: a file dropped while the Capture sheet is open is attached to it (`captureDrop.ts`), not saved alone.

## M3 — "Save to Mimmo" Shortcut (2026-12-08/09) — owner check 1–6 passed on iPhone

- Built: `ingest` (Hosting `/api/ingest`, key compared trimmed + constant-time, busboy, JSON `{status,message,itemId}`
  with 401/400/413/415); one `save()` router for both entry points → `createItem` / `addPart` (§6.6) / `addContent` (§6.7);
  `capture` callable also takes `itemId`. Dedupe now checked before files are stored. `shortcut/README.md` build guide.
  86 unit + 48 emulator tests.
- Deviations: ingest has a separate `url` field: when it's one link it is the item's link and the clipboard counts only if it
  holds words (empty / same link / a stale other link → `needs_content`). `proc.receivedIdx` added (resent parts aren't
  counted twice). Shortcut text CRLF → LF. iCloud link not stored in the repo (it contains the key). Advisor plan by the
  session itself (Opus), review by an Opus subagent.
- **For M4:** backfill and queueing must skip shares still receiving parts (`isReceivingParts`); queue a completed share in
  `addPart`'s last-part branch; `retryQueued` finishing a stalled share must set `totalParts = receivedParts` and write its
  dedupe doc (use `updatedAt` as "last part" time). processItem must re-check `proc.reason`/`updatedAt` before writing
  `ready` (addContent may land mid-processing). Notes: added text goes to `ownerText`, so the note input = `noteText + ownerText`.
- For M6/§7.6: adding files changes an item's file hash but the old `file:` dedupe doc stays; delete dedupe docs by `itemId` query.
- Gotchas: iOS sends a Form **without** files as `application/x-www-form-urlencoded` (busboy reads both). The Google app
  shares `share.google/…` links that only forward in a browser (HEAD lands on a google.com page): M4 link input must not
  treat that page as the article (→ needs_content). Substack links keep `?r=<referral>` (not stripped; same for the owner).
  Shortcut built from `shortcut/README.md`; no-connection check via Get Network Details works on the owner's iOS.

## M4 — AI for text items (2026-12-09)

- Built: `lib/gemini` (REST, structured JSON via `responseJsonSchema`, `thinkingLevel: minimal`) + fake; `processItem` task queue
  (2 concurrent, 0.2/s, 540 s, 1 GiB, 3 attempts); inputs note / reel / post / tiktok / link (fetch 10 s / 5 MB, Readability via lazy
  jsdom, og fallback, `<meta charset>` sniff); prompt + schema (`processing/prompt.ts`, language first); topics by `topicKey`, ids =
  hash(parent|key); embedding with `title: … | text: …` doc format → `itemIndex` (vector index flat 768); `retryQueued`; `retryItem` +
  Retry button / summary / reason on the minimal item page. `functions/scripts/run-smoke.mjs` = live smoke (needs GEMINI_API_KEY env).
- Models confirmed on the live models list: `gemini-3.5-flash-lite`, `gemini-embedding-2` (768, auto-normalised, no taskType).
  Free-tier numbers aren't published any more — only visible in AI Studio → Rate limit (not re-checked by this session).
- Deviations: every (re)start writes `proc.runId` and the task carries it — a task whose run is no longer current is skipped/discarded
  (replaces the `updatedAt` check; **M6 title edits don't touch runId, content edits must set a new one + enqueue**). No backfill script:
  `retryQueued` restarts text items left `processing` > 60 min (back-fills M2–M3; `proc.stalls`, 3 → `failed`). Gemini 503 = quota
  (`queued`). Backoff 60 s–30 min (not 1→5→30). Photos/PDFs/YouTube are skipped (`canProcess`) and stay Processing until M5 widens it;
  `retryQueued` then back-fills them.
- **Live: free-tier Gemini answers 503 "high demand" often** (owner's first 3 saves all queued). Now: 2 short in-task retries, then
  `generationFallbackModel` (`gemini-3.1-flash-lite`), only then `queued`. The wait reason is logged (`Gemini said wait`). Stalled share whose photos already exist is deleted (as `addPart`). Parent topics count only direct items.
- For M7: query embeddings must use `task: search result | query: …`; topic/type-filtered vector search needs a composite vector index.
- Live 2026-12-09: first `retryQueued` run back-filled 5 text items (4 ready; a long Substack article → `queued` in the burst). The
  owner's share.google link DID resolve server-side this time ("The Map Is Not the Territory"). Gotchas: emulator logs a 403 for the GEMINI secret and then uses the fake (fine). Tasks emulator dispatches with the queue's rate
  limit, so a local save takes ~5–10 s to turn ready. The model copied a German heading as title until the prompt said "translate it".

## M5 — AI for photos, PDFs, YouTube (2026-12-09)

- Built: `processing/media/images.ts` (sharp loaded lazily; one decode → ≤1600 px JPEG for Gemini, 400 px `thumb.jpg`, HEIC full JPEG copy;
  heic-decode wasm fallback since sharp's prebuilt libvips reads AV1-HEIF only, not iPhone HEVC); `media/pdf.ts` (pdfjs-dist 6 legacy +
  cmaps/standard fonts, text ≤100k chars, metadata, first page via @napi-rs/canvas; "scan" = < 50 chars/page → PDF inline ≤15 MB, else
  Gemini Files API); YouTube = `fileData` watch URL + `MEDIA_RESOLUTION_LOW`, `thumb` = i.ytimg link; web rows show thumbnails (`Thumb`).
  Live smoke (8 calls) passed: book cover, text PDF, Italian scanned lease, "Me at the zoo". 140 unit + 75 emulator tests.
- Deviations: `extractedText` is added to the schema only when asked (photos/scans/video); notes/reels/TikToks never store the model's.
  `ProcessError({final})` fails at once (unreadable file, "Too long to process" = a 400 over the token limit; a 429 on input tokens stays
  `queued`). `saveMedia` writes thumb/HEIC swap/page counts BEFORE the AI call (queued items show thumbnails); HEIC sha256 kept for dedupe.
  Scan transcription capped at ~10k words; `geminiTimeoutMs` 240 s. `canProcess` removed: `retryQueued` back-fills old files items.
- Live on Linux 2026-12-09: first sweep after deploy back-filled 3 PDFs + a 3-photo share → ready with thumbnails and page counts
  (sharp, pdfjs, @napi-rs/canvas all load on nodejs22). Owner checks 1–4 passed (book cover, PDF, YouTube, screenshot). Still untested: real iPhone HEVC HEIC
  (fixtures are AV1-HEIF; owner skipped as rare) — if one ever fails, suspect the heic-decode fallback in `images.ts`. Fixtures are generated in `functions/test/fixtures.ts` (no binaries).
- For M6: edits to `extractedText` must be used as input on `reason=edit` (re-processing re-reads files today and overwrites it); an empty
  new result doesn't clear old `extractedText`; delete by `items/{id}/` prefix (thumb.jpg, stale JPEG copies). Gotcha: run vitest from the
  repo root; stopping `npm run emulators` leaves the emulator processes holding ports (kill them).

## M6 — Library & item detail (2026-12-09) — deployed; owner checks passed (4–5 after the Safari menu fix)

- Built: `updateItem` (title → `titleSetByOwner`, no re-run; note/owner/extracted text → `reason=edit`, new runId, enqueue; note edit
  refreshes `preview`; reels/TikToks: one text = `ownerText` + `extractedText`) and `deleteItem` (first sets `proc.runId='deleted'`
  so a run in flight writes nothing, then files by `items/{id}/` prefix → content → index → dedupe by `itemId` → topic counts + card,
  content/index deleted again in that transaction, prefix swept again at the end). Web: `groupLibrary` (pure, tested), collapsible
  sections (kept in sessionStorage), `?type=` chips; item page with entities, transcript `<details>`, photos/PDF rows/YouTube frame,
  topic chips, `…` menu (Edit sheet, Delete confirm), Retry, needs-content banner (capture with `itemId`). 161 unit + 85 emulator tests.
- Deviations: new `content.extractedTextSetByOwner` — set when the owner edits `extractedText`; prepareInput then uses that text as is
  (links aren't re-read, PDF text layers skipped, model isn't asked to transcribe). **Limitation:** photos/PDFs added later to such an
  item aren't transcribed (flag stays). "Reels" chip also shows Instagram posts. Library counts are of visible items (filter-aware).
  Topics left at 0 items are hidden by grouping; `lastItemAt` isn't lowered on delete (M9 tidy-up can clean both).
- Advisor plan by the session itself (Opus); review by an Opus subagent (fixed: delete racing a run; Edit sheet re-sending stale values).
- Gotchas: PowerShell blocks `npm.ps1`/`npx.ps1` here — use `npm.cmd`/`npx.cmd`. The emulator's fake Gemini puts everything in topic
  "Notes"; to see real grouping locally, write topics/items with the Admin SDK (`FIRESTORE_EMULATOR_HOST`) from a temp script.
- Fix after owner check: the `…` menu closed on blur, and Safari doesn't focus a tapped button,
  so Edit/Delete taps were lost on iPhone. Menu now closes on `focusin` outside instead (ItemMenu.test).

## M7 — Recall: the answer (2026-12-10) — deployed; owner checks 1–4 passed on iPhone

- Built: `recall` streaming callable (180 s): chat + user message → chunk `{chatId}` → findNearest top 25 (`task: search result |
  query:`) + `searchTerms array-contains-any` (≤30 terms, ranked by overlap) + topics named in the question (+ subtopics) → RRF k=60
  top 20 → `recall/prompt.ts` → `gemini.streamText` (SSE) → `SourcesSplitter` hold-back → refs checked → assistant message. Web: Home
  ask bar (pinned on phone, `--kb-inset`), `/chat/:id`, Sources (notes verbatim, cards, 10 + Show more), Chats. 209 unit + 93 emulator
  tests. Live smoke (7 calls): `node functions/scripts/run-smoke.mjs recall [case]`.
- Deviations: prompt refs `S1…S20` (mapped back); failed answers saved with `failed: true` (+ `text` in the reply); in-house Markdown
  → React text. Streamed answer lives in `recallStore`; sources show from the final reply, so the chat doesn't wait for the listener.
  **Firestore uses `memoryLocalCache`, not IndexedDB (TDD §10):** on the iPhone app, live updates (new chats, saved answers) came
  minutes late — iOS IndexedDB stalls after backgrounding and persistent mode writes every update there first. Forcing long polling
  did NOT help (slower). Also `useFirestoreWake` (network restart after ≥3 s hidden) and a reload on service-worker `controllerchange`
  (before it, the first open after a deploy still ran the old build — owner tests ran one version behind).
- Prompt: the user turn says "reply in the language of this question" (else Italian items pulled answers into Italian). Miscounts happen.
- **For M8:** composer + last 6 messages (skip `failed`) in `recallRequest` turns; `waitingForQuestion` handles only a chat's first
  question; `useSources` maps fetch errors to `'missing'` — split out an error state before "Deleted item". Gotchas: write scripts
  with the Write tool (Bash heredocs mangle backslashes); the Firestore emulator supports findNearest. Advisor plan by the session (Opus).

## M8 — Recall: follow-ups & honesty (2026-12-10) — owner check passed (4/4)

- Owner check: all four passed on iPhone; then hit the Gemini free-tier daily cap (Google's limit, resets daily — not a Mimmo bug).

- Built: `recall/history.ts` (read before the new question is saved: answered pairs only, failed answers + their question skipped,
  last 6, previous question, previous sources = last answer's sources or its closest when `none`); retrieval text = question +
  previous question (new one first: its words win the 30-term cap); previous sources appended after the fused top 20; earlier
  answers sent as model turns **in the output format**, ids re-mapped to today's S-refs (shows "the second note" its order); prompt
  rule 8. Web: `ChatComposer` (pinned, waits until the previous answer is saved), `ClosestSources`, `SourceCards` (`GoneCard`:
  "Deleted item" vs "Couldn't load this source"), `useOpenAtEnd`. 219 unit + 96 emulator tests. Live smoke (3 calls) passed:
  `node functions/scripts/run-smoke.mjs recall naples|second|none`.
- Deviations: assistant messages store `replyTo` (user message id; TDD §5.5 addition) so overlapping calls (Q1,Q2,A1,A2 after a
  dropped iOS stream) pair correctly; older messages fall back to adjacency. Follow-ups add ≤ 10 previous sources (≤ 30 candidates,
  TDD says 20). Closest section dimmed by tone (flat cards, `--text-2` titles), not the mock's 0.72 opacity (contrast rule wins).
  Pending answers carry `after` (messages already in the chat) + `stale` (190 s after the call ends, composer stops waiting).
- Gotchas: scroll with `window.scrollTo(scrollHeight)`, not `scrollIntoView` (the end hides behind the composer). The Functions
  emulator serves the build made at `npm run emulators` start — rebuild/restart to test server changes in the local app.
  Advisor plan by the session (Opus); review by an Opus subagent (fixed: overlapping calls, 40-candidate cap, empty sources lines).

## M9 — Weekly topic tidy-up (2026-12-10) — deployed; first run Sun 13 Dec 03:00, owner check after it

- Built: `functions/src/tidy/` — `prompt.ts` (tree as text with T1/i1 refs; ≤5 titles per topic, all titles of a top-level
  topic with > 25 direct items and no subtopics; `TIDY_SCHEMA` = `merges`/`splits`/`renames` arrays + `reason`), `plan.ts`
  (merges → splits → renames on a copy; a bad op is skipped with a reason, the rest apply; `checkResult` throws on item loss,
  3 levels, duplicate names; `countTopics` recounts `itemCount`/`lastItemAt` = newest direct item's `createdAt`, lists empty
  topics), `names.ts` (English check: ASCII only + foreign-word list), `runTidy.ts`, `tidyTopics.ts`. 260 unit + 103 emulator tests.
- Deviations: applied in ONE transaction (re-reads all topics + items, re-plans on fresh data) instead of batches, so a failed
  run truly changes nothing; emulator test moves 600 items (> 1,200 writes) fine. Merging subtopics of different parents is
  refused (FR-17's "Pastry shops › Vienna" + "Travel › Vienna"). Split subtopics need ≥ 2 items. Quota/503 → the scheduled run
  throws → Cloud Scheduler retries (2×, ≥ 10 min); `timeoutSeconds` 170 (< scheduler's 180 s deadline). Item `updatedAt` not touched.
- **Owner decision: no on-demand live tidy-up in v1** (maybe later). `force-tidy.ts` (`node functions/scripts/run-smoke.mjs tidy`)
  runs only against emulators here (no Google ADC on this PC; reading the firebase CLI token was refused). Live smoke = Sunday's run.
- To check after a run: `tidyLog` (status, applied/rejected with reasons, counts) via the Firebase MCP / Console.
- Known: a processItem run that started before a tidy may re-create a merged/renamed topic name (fixed next week).
  Advisor plan by the session (Opus); review by an Opus subagent (fixed: cross-parent merges, place names, one-item subtopics).

## M10 — Acceptance & hand-over, light (2026-12-13) — owner check AT-8 passed; Version 1 done

- Owner decision: **light M10**. The automated live suite (`tests/acceptance/`, testTag, ~60 Gemini calls) was skipped:
  AT-1…AT-7b were already passed by hand in M3–M8, and the suite would need a service-account key on this PC (no
  ADC/gcloud here; a script can't get an owner ID token for `recall`). Build it later if the model or recall changes a lot.
- Built: `docs/USING_MIMMO.md` (plain-language guide); `.gitattributes` (`eol=lf`): `core.autocrlf=true` had rewritten
  34 files as CRLF and `format:check` failed although git content was unchanged.
- Checked: first Sunday tidy ran 13 Dec 03:00 → `applied`, 2 empty topics deleted, 1 cross-parent merge rejected (as designed).
  Usage: 23 items (all ready), ~6 MB files — far inside free tiers. MASTER §5 on every screen at 375/768/1024/1440 (local
  emulator, scripted audit: no horizontal overflow, no target < 44 px, focus ring, reduced motion): nothing to fix.
- No deploy (no app change). Gotcha: the browser pane isn't signed in to the live app (owner-only Google sign-in), so
  visual checks run on the emulator app.
