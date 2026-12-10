# Mimmo — Technical Design Document

| | |
|---|---|
| **Product** | Mimmo — personal "second brain" |
| **Status** | Draft v1.0 |
| **Date** | 2026-12-07 |
| **Inputs** | [PRD.md](PRD.md) v1.3 · [design-system/mimmo/MASTER.md](design-system/mimmo/MASTER.md) (visual source of truth) · owner grilling session 2026-12-07 |
| **Out of scope** | Build stages and order of work: a separate implementation plan, grilled with the owner after this TDD |

---

## 1. Overview (plain language)

**What gets built.** Mimmo is three things:

1. **The app**: one website that installs like an app on your iPhone home screen and on Windows. Here you write notes, drop files, browse the Library and chat with your saved stuff.
2. **The "Save to Mimmo" Shortcut** on the iPhone. It sits in the Share Sheet of Instagram, TikTok, Photos, Safari, WhatsApp, Files… and sends whatever you share to Mimmo in one tap.
3. **The backend** in Google's Firebase. It receives what you save, keeps it, asks Gemini (Google's AI) to understand it, and answers your questions.

**How a save works.** You share something, and Mimmo stores it right away (you see it in the Library within a second). A background worker then sends it to Gemini, which writes a title and summary, reads the text in photos and PDFs, lists the places, books and people it mentions, and files it under one or more topics. The worker also turns the item into a list of numbers (an "embedding") that captures its meaning, which is how Mimmo later finds "pastry shops" in a reel that only says "Konditorei".

**How a question works.** You type a question on Home. Mimmo searches your items three ways (by meaning, by words, and by topic/names), hands the best matches to Gemini with strict rules (use only these items and invent nothing), and streams back the answer. The sources are shown under the answer: your notes word for word, everything else as cards that open the item.

**What it costs.** €0 is the target, and it holds at personal volume:
- Gemini runs on the free tier in a separate Google project with no card attached, so it cannot charge you. The trade-off: the free tier allows only so many AI calls per day. Mimmo uses the **Flash-Lite** model (about 500 calls a day) and spends about one call per saved item and one per question. If the daily allowance runs out, items wait as "Queued" and finish by themselves later.
- Firebase stays inside its free allowances. Your photos and PDFs are stored in a US location because that's where the free 5 GB lives. Everything else stays in Europe.
- The only email you'd ever get is the €1 budget alert.

**Where things live.** The code is in the Mimmo folder on this PC, with full history (git), not on GitHub for now. Your data (items, files, chats) lives in Firebase, so it is safe even if the PC breaks.

---

## 2. Decision log

| # | Decision | Source |
|---|---|---|
| D1 | Firestore, Cloud Functions, Cloud Tasks in **europe-west1** | Grilling R1 |
| D2 | **TypeScript** everywhere; PWA in **React** (Vite); Functions in TypeScript (Node.js 22) | Grilling R1 |
| D3 | Gemini **Flash-Lite** for all generation (processing, topics, answers) + Gemini **embedding** model; model IDs in one config file | Grilling R1, revised after research (§13) |
| D4 | **Local git only**; GitHub later. No off-PC code backup; risk accepted | Grilling R1–R2 |
| D5 | One real Firebase project + **Firebase Emulator Suite** on this PC for testing | Grilling R1 |
| D6 | Max **25 MB per file** | Grilling R1 |
| D7 | Recall shows **up to 10 sources**, then "Show more"; notes always quoted in full | Grilling R1 |
| D8 | **One Google account** owns the Firebase project and the Gemini project, and is the only allowed sign-in | Grilling R2 |
| D9 | One share of several images = **one item** | Grilling R2 |
| D10 | AI titles/summaries in the item's language if Italian or English; **any other language becomes English**; original text kept verbatim; **topic names always English** | Grilling R2–R3 |
| D11 | Content edits **re-process** the item; an owner-typed title is never overwritten | Grilling R2 |
| D12 | Quota errors → `queued`, retried indefinitely; other errors → 3 attempts then `failed` + **Retry** | Grilling R2 |
| D13 | **No Delete chat** in v1 | Grilling R2 |
| D14 | Item delete is **permanent** (item + files) behind a confirm; no trash | Grilling R3 |
| D15 | Stay **signed in** until manual sign-out | Grilling R3 |
| D16 | Problems surface **in-app only** + the €1 budget alert | Grilling R3 |
| D17 | This document: `TDD.md`, plain overview first | Grilling R3 |
| D18 | Cloud Storage default bucket in **us-central1** (free 5 GB); everything else stays in Europe | Post-research decision |
| C1 | All visuals (colours, icons, type, layout, copy of UI states) come from MASTER.md; this TDD defines none | PRD NFR-7 |
| C2 | Reels/TikToks are never downloaded; the owner supplies their text | PRD §5.3 |

**Deliberate deviations from PRD §7.2 (simplified data model):** item data is split across three documents (light card / full content / search index) and chat messages live in a sub-collection. The fields are the same; only the storage changes, for speed and cost (§5).

---

## 3. Architecture

```
 iPhone Share Sheet ── Shortcut "Save to Mimmo" ──HTTPS + X-Mimmo-Key──┐
                                                                     ▼
 PWA (iPhone + PC) ──Firebase Auth (Google)──►  Firebase Hosting  /api/ingest ──► fn ingest (HTTP)
        │                                         (serves the PWA)
        │ callable functions (ID token)                                      │
        ├──► capture · updateItem · deleteItem · retryItem ───────┐          │
        ├──► recall (streaming) ──────────────┐                   ▼          ▼
        │                                     │          shared service: createItem()
        │ realtime reads (owner only)         │                   │ enqueue
        ▼                                     │                   ▼
 Firestore (europe-west1)  ◄──────────────────┴──── Cloud Tasks queue ──► fn processItem
   items · items/{id}/content · itemIndex (vectors)          ▲                   │
   topics · chats/{id}/messages · dedupe · tidyLog           │                   │ Gemini API
 Cloud Storage (us-central1): uploads/ · items/              │                   ▼ (separate project,
                                              fn retryQueued (every 30 min)       free tier, no billing)
                                              fn tidyTopics  (weekly)
```

### 3.1 Request flows

**Shortcut save:** Shortcut → `POST /api/ingest` (multipart) → `ingest` checks key → normalise + dedupe → write `items` doc (`processing` or `needs_content`) → store files → enqueue `processItem` → reply `{status, message}` → Shortcut shows a notification.

**Web save:** the PWA uploads files straight to Storage (`uploads/…`), then calls `capture` with the text/link and the upload paths → same `createItem()`.

**Processing:** `processItem` (Cloud Task) → read inputs → one Gemini generation call (structured JSON) → assign topics → one embedding call → write card, content and index → `ready`.

**Recall:** PWA calls `recall` (streaming callable) → hybrid retrieval → one Gemini generation call, streamed → validated sources saved with the message.

### 3.2 Functions (all 2nd gen, europe-west1, min instances 0)

| Function | Trigger | Job |
|---|---|---|
| `ingest` | HTTPS (Hosting rewrite `/api/ingest`) | Shortcut entry point; auth by `X-Mimmo-Key` |
| `capture` | Callable | Web entry point; auth by Firebase ID token |
| `processItem` | Task queue (Cloud Tasks) | AI processing of one item |
| `updateItem` | Callable | Edit title/content; re-enqueue on content change (D11) |
| `deleteItem` | Callable | Permanent delete (D14) |
| `retryItem` | Callable | Retry a `failed` item |
| `recall` | Callable, streaming | Chat answers |
| `retryQueued` | Schedule, every 30 min | Re-enqueue `queued` items |
| `tidyTopics` | Schedule, Sundays 03:00 Europe/Rome | Weekly topic tidy-up |

Every callable and HTTP function rejects callers that are not the owner (§12).

---

## 4. Repository layout

npm workspaces, one repo at `Mimmo/`:

```
Mimmo/
  docs/                       PRD.md · TDD.md · IMPLEMENTATION_PLAN.md · PROGRESS.md
  docs/design-system/mimmo/   MASTER.md · tokens.css · preview.html
  firebase.json  .firebaserc  firestore.rules  firestore.indexes.json  storage.rules
  shared/                     types, constants, config (models, limits), url normalisation, type detection
  functions/                  src/{ingest,capture,process,recall,topics,items,lib}/ · test/
  web/                        src/{screens,components,lib,styles}/ · public/ (icons, manifest)
  shortcut/                   README.md (action-by-action spec) + exported .shortcut file
  tests/acceptance/           seed data + scripts for AT-1…AT-8
```

- `shared/config.ts` holds every tunable value: model IDs, embedding size, file limit, source count, retrieval sizes, thresholds, retry timings.
- Functions are bundled with esbuild so `shared/` is inlined at deploy time.
- `web/src/styles/tokens.css` is a copy of `docs/design-system/mimmo/tokens.css`. A build check fails if the two differ.

---

## 5. Data model (Firestore)

### 5.1 `items/{itemId}`: the card (small; read by the app)

| Field | Type | Notes |
|---|---|---|
| `type` | string | `note · instagram_reel · instagram_post · tiktok · youtube · pdf · image · link` |
| `status` | string | `processing · ready · queued · needs_content · failed` |
| `createdAt`, `updatedAt` | timestamp | |
| `sourceUrl` | string? | as shared |
| `normalizedUrl` | string? | §6.3 |
| `title` | string? | AI or owner |
| `titleSetByOwner` | bool | D11: AI never overwrites when true |
| `summary` | string? | AI; language per D10 |
| `language` | string? | ISO 639-1 of the original content |
| `entities` | array | `{kind: place·book·paper·product·person·other, name, details}` |
| `topicIds` | string[] | 0–3 topics |
| `files` | array | `{path, kind: image·pdf, mime, size, sha256, width?, height?, pages?}` |
| `thumb` | string? | Storage path or external URL (YouTube `i.ytimg.com`) |
| `preview` | string? | first ~200 chars of a note (Home/Library rows) |
| `proc` | map | `{attempts, lastError, nextAttemptAt, reason: new·edit·retry·content_added, totalParts?, receivedParts?}` |

### 5.2 `items/{itemId}/content/main`: the full text (read only on the detail page and in sources)

| Field | Notes |
|---|---|
| `noteText` | notes only; verbatim, never modified by the AI |
| `ownerText` | text the owner supplied (Meta AI text for reels/TikToks, text pasted with a link) |
| `extractedText` | OCR, PDF text, article text, YouTube summary/transcript; for reels/TikToks = `ownerText` (FR-13) |

### 5.3 `itemIndex/{itemId}`: the search index (server-only, never sent to the app)

| Field | Notes |
|---|---|
| `embedding` | Firestore vector, 768 dimensions |
| `searchTerms` | ≤ 40 normalised terms (lowercase, no accents): key words in the original language + English and Italian equivalents + entity names. Powers keyword search across languages |
| `topicIds`, `type`, `createdAt` | copies for filtering |

**Why split:** the Library loads every card. A card is about 1 KB; an embedding alone is about 6 KB and full texts can be much larger. Splitting keeps Library loads small and free-tier reads low.

### 5.4 `topics/{topicId}`

`name` (English, D10) · `nameKey` (normalised, for matching) · `parentId` (null = top level; max 2 levels) · `itemCount` · `lastItemAt` (orders Library sections) · `createdAt`, `updatedAt`.

### 5.5 `chats/{chatId}` and `chats/{chatId}/messages/{messageId}`

Chat: `title` (first question) · `createdAt` · `updatedAt`.
Message: `role: user·assistant` · `text` · `match: direct·none` · `sourceItemIds[]` (ordered, all of them; the app shows 10 + "Show more", D7) · `closestItemIds[]` · `createdAt`.
Sources pointing to a deleted item render as "Deleted item" (D14).

### 5.6 Housekeeping collections (server-only)

- `dedupe/{sha256(key)}`: `{itemId, createdAt}`. The key is `url:<normalizedUrl>` or `file:<itemContentHash>`. Created in the same transaction as the item, so two quick identical shares cannot both get through.
- `tidyLog/{runId}`: what each weekly tidy-up changed.

### 5.7 Indexes (`firestore.indexes.json`)

- Vector index: `itemIndex.embedding`, 768 dims, flat, cosine.
- `items`: `status ASC, createdAt DESC`; `topicIds ARRAY_CONTAINS, createdAt DESC`.
- `items`: `status ASC, proc.nextAttemptAt ASC` (retry scan).
- `itemIndex`: `searchTerms ARRAY_CONTAINS_ANY` and `topicIds ARRAY_CONTAINS_ANY` (single-field, automatic).

### 5.8 Storage layout (bucket in us-central1, D18)

- `uploads/{uid}/{uploadId}/{filename}`: web uploads before `capture` claims them; deleted after 1 day by a lifecycle rule.
- `items/{itemId}/{fileId}.{ext}`: kept files (images, PDFs; never videos, FR-14).
- `items/{itemId}/thumb.jpg`: 400 px thumbnail (photos, first page of a PDF).

---

## 6. Ingest

### 6.1 Endpoints

| | Shortcut | Web app |
|---|---|---|
| Entry | `POST https://<project>.web.app/api/ingest` | callable `capture` |
| Auth | header `X-Mimmo-Key` (Secret Manager `INGEST_KEY`, compared in constant time) | Firebase ID token, uid = owner |
| Body | `multipart/form-data` | JSON |
| Files | inside the request (Shortcut resizes images first, §11) | uploaded to Storage first, paths passed in |

Fields (both entry points): `url?` · `text?` · files (`file` parts or `uploadPaths[]`) · `itemId?` (add content to an existing item) · `partIndex?`, `totalParts?` (multi-image shares from the Shortcut, §6.6).

Response: `{status: "saved"|"duplicate"|"error", itemId, message, savedAt?}`, where `message` is shown as-is. Copy: "Saved to Mimmo" · "Already saved on 3 Dec" · a plain error such as "File too large (max 25 MB)".

### 6.2 Limits

- 25 MB per file (D6); otherwise a `413` with the message above.
- Accepted file types: PDF, JPEG, PNG, HEIC, WebP. HEIC is converted to JPEG server-side.
- Cloud Functions caps one HTTP request at 32 MB, so the Shortcut sends images one per request (§6.6).

### 6.3 URL normalisation (`shared/url.ts`)

1. Trim; add `https://` if missing; lowercase the host; strip `www.` and `m.`; drop the `#fragment`.
2. Remove tracking parameters: `utm_*`, `igsh`, `igshid`, `si`, `fbclid`, `gclid`, `ref`, `feature`, `_r`, `_t`, `is_from_webapp`, `sender_device`.
3. Platform canonical forms:
   - Instagram: `instagram.com/{reel|p}/{code}` (`/reels/` and `/tv/` → `reel`).
   - TikTok: `tiktok.com/@{user}/video/{id}`. Short links (`vm.`/`vt.tiktok.com`) are resolved by following redirects with a HEAD request; nothing is downloaded.
   - YouTube: `youtube.com/watch?v={id}` from `youtu.be/{id}`, `/shorts/{id}`, `/live/{id}`, `m.youtube.com`.
4. Remove the trailing slash.

### 6.4 Type detection

| Input | Type |
|---|---|
| Instagram `/reel/` link | `instagram_reel` |
| Instagram `/p/` link (with or without images) | `instagram_post` |
| TikTok link | `tiktok` |
| YouTube link | `youtube` |
| Other single link (optionally with text) | `link` (text kept as `ownerText`) |
| PDF file | `pdf` |
| One or more images, no Instagram link | `image` (D9: one item) |
| Text only, or text with several links | `note` (verbatim) |

**Needs content (FR-1a, FR-15):** a reel/post/TikTok link whose text is empty, or only the same link, is saved as `needs_content` and not queued.

### 6.5 Duplicates (FR-6)

- Links: key `url:<normalizedUrl>`.
- Files: SHA-256 of each file; item hash = SHA-256 of the sorted file hashes; key `file:<hash>`.
- Notes are never de-duplicated.
- In a transaction: if `dedupe/{key}` exists, reply `duplicate` with the existing `itemId` and `createdAt`; otherwise create the dedupe doc and the item together.

### 6.6 Multi-image shares from the Shortcut (D9)

Request 1 carries `totalParts=N`, `partIndex=0` and the first image, and gets back an `itemId`. Requests 2…N carry that `itemId`. The item stays `processing` but is not queued until `receivedParts == totalParts`. If parts stop arriving, `retryQueued` queues the item 10 minutes after the last part with whatever arrived. Duplicate check for multi-image items runs when the last part arrives; on a match the new item is deleted and the reply is `duplicate`.

### 6.7 Adding content to an item (FR-15)

`itemId` + text and/or files on an existing `needs_content` item (or any item, from the detail page): text is appended to `ownerText`, files to `files`, `proc.reason = content_added`, status → `processing`, enqueue.

---

## 7. Processing pipeline (`processItem`)

Queue settings: max 2 concurrent, ≤ 0.2 dispatches/second (about 12 a minute, under the free per-minute limit), 540 s timeout, 1 GiB memory, task retries: 3 attempts with backoff 1 min → 5 min → 30 min.

### 7.1 Inputs by type

| Type | What is prepared before calling Gemini |
|---|---|
| note | `noteText` |
| instagram_reel / tiktok | `ownerText` (+ images if added); `extractedText = ownerText` |
| instagram_post | `ownerText` + all images |
| image | all images (Gemini reads the text in them) |
| pdf | text layer extracted locally with `pdfjs-dist` (free, no AI quota). First page rendered to a thumbnail (`@napi-rs/canvas`). Gemini gets the first ~30k characters plus the PDF's metadata. **If there's no text layer (a scanned PDF)**, the PDF file itself is sent: inline if under 15 MB, otherwise through the Gemini Files API |
| youtube | the YouTube URL passed to Gemini as video input at low media resolution; thumbnail = `i.ytimg.com/vi/{id}/hqdefault.jpg` (a link, not stored) |
| link | page fetched server-side (10 s timeout, 5 MB cap), main text extracted with Mozilla Readability; `og:title`/`og:description` as fallback; `ownerText` if any |

Images go through `sharp`: EXIF-rotated, HEIC → JPEG, a 400 px thumbnail stored, and up to 1600 px sent to Gemini.

### 7.2 One generation call per item (structured JSON output)

The model is told the current topic list (name + parent) and returns JSON matching this schema:

```
title          ≤ 80 chars
summary        2–4 sentences
language       ISO code of the ORIGINAL content
extractedText  images: all readable text · scanned PDF: full text · youtube: detailed summary, ≤ 1500 words · else omitted
entities[]     {kind, name, details}   e.g. {place, "Café Demel", "Vienna"} · {book, "Thinking, Fast and Slow", "Daniel Kahneman"}
searchTerms[]  ≤ 40: key words in the original language + English and Italian equivalents ("konditorei","pastry shop","pasticceria")
topics[]       1–3 × {topic, subtopic|null}, reusing existing names when they fit
```

Prompt rules: 
- **Language (D10):** title and summary in Italian if the content is Italian, English if English, otherwise English. Topic names always English. Never translate `noteText` or `ownerText`.
- Use only what is in the content. If something is unclear, leave it out.

After the call:
- Ignore `title` if `titleSetByOwner` (D11).
- Store `extractedText` (except for notes and reels, which keep their own text).
- Normalise `searchTerms` and add entity names.

### 7.3 Topic assignment (FR-17–FR-19)

For each returned `{topic, subtopic}`:
1. Normalise to a `nameKey` (lowercase, no accents, basic singular form).
2. Match an existing topic by key; create it if missing.
3. Same for the subtopic under that parent. Never deeper than 2 levels.

The item gets the deepest topic of each pair. `itemCount` and `lastItemAt` are updated in the same transaction, and counts of topics the item left are decreased.

### 7.4 One embedding call per item

- Model: Gemini embedding model, 768 dimensions.
- Input: `title: {title} | text: {summary} · {entities} · {searchTerms} · first 6,000 chars of the main text`.
- Written to `itemIndex` with `searchTerms`, `topicIds`, `type`, `createdAt`.

### 7.5 Status and errors (FR-8, FR-10, D12)

```
           ┌──────── needs_content ◄── reel/TikTok link without text
 new ──► processing ──► ready ──(content edit, D11)──► processing
           │   ▲
 quota 429 ▼   │ retryQueued (every 30 min)
         queued
           │
 other error, 3 attempts ──► failed ──(Retry button)──► processing
```

- **Quota** (`429` / `RESOURCE_EXHAUSTED`): status `queued`, `nextAttemptAt` = now + 30 min, task ends without an error (no attempt used). Daily limits reset at midnight Pacific time; `retryQueued` keeps trying, at most 10 items per run. No item is ever lost (NFR-2).
- **Other errors** (timeouts, unreadable file, private video, page that can't be fetched): the task throws, so Cloud Tasks retries. On the 3rd failure the status becomes `failed` with a short `lastError` shown on the item.
- While an edited item is re-processing it keeps its old data and topics, so it stays in its Library sections with a "Processing…" badge.

### 7.6 Edits and deletes

- `updateItem`:
  - A title change sets `titleSetByOwner = true` and doesn't re-process.
  - A change to `noteText`, `ownerText` or `extractedText` re-processes (`reason = edit`).
- `deleteItem` (D14) removes, in this order: Storage files → `content/main` → `itemIndex` → `dedupe` docs → topic counts → the card.

---

## 8. Topics

- **At save time:** reuse first (§7.3). The prompt includes the full topic tree, which stays small at personal volume.
- **Weekly tidy-up (`tidyTopics`, FR-20):**
  1. Load the topic tree with counts and up to 5 item titles per topic. For topics with more than 25 direct items and no subtopics, load all of their item titles.
  2. One Gemini call returns a list of operations: `merge {from, into}` · `rename {topic, newName}` · `split {topic, subtopics: [{name, itemIds}]}`.
  3. Validate: no loss of items, ≤ 2 levels, English names. Apply in batched transactions (rewrite item `topicIds` in `items` and `itemIndex`, fix counts). Delete topics left with 0 items.
  4. Write `tidyLog`. A failed run changes nothing and simply runs again next week.
- The owner never edits topics (FR-21). Topics are read-only in the app.

---

## 9. Recall (`recall`, streaming callable)

**Input:** `{chatId?, question}`. Without `chatId` a chat is created; its title is the question. The user message is saved first.

### 9.1 Retrieval (FR-30)

1. **Retrieval text:** the question. For follow-ups, the previous user question is added.
2. **By meaning:** embed the retrieval text with the query prefix (`task: search result | query: …`), then `findNearest` on `itemIndex.embedding`, cosine, top 25, keeping the distance.
3. **By words:** normalise the question (lowercase, no accents, Italian/English stop-words removed), take ≤ 30 terms, and query `searchTerms array-contains-any`, top 25.
4. **By topic/name:** match question terms against topic `nameKey`s (topic list cached per instance), then `topicIds array-contains-any`, top 25.
5. **Follow-ups:** the previous answer's sources are always included, so "show me the second note in full" works.
6. **Combine:** reciprocal rank fusion (k = 60); top 20 become the candidates. Each candidate's details are loaded:
   - notes: full text, up to 4,000 chars each in the prompt;
   - other items: title, type, date, summary, entities, link and the first 1,500 chars of their text.

### 9.2 The answer (FR-26–FR-29)

One Flash-Lite call with the last 6 messages of the chat and the candidates. Rules in the system prompt:
- Answer **only** from the candidates; never invent items, names or facts. Every claim must come from a listed source.
- Write in the **language of the question** (FR-28).
- If nothing truly matches, start with "Nothing saved on this." in the question's language, and pick at most 3 closest candidates.
- Never rewrite notes. The app quotes them itself.

Output format: the answer text in Markdown, then a line `<<<SOURCES>>>`, then JSON `{match: "direct"|"none", sources: [ids in order], closest: [ids]}`.

### 9.3 Streaming and validation

- The function streams the text with `sendChunk` and holds back the last few characters so a partial `<<<SOURCES>>>` never reaches the screen.
- It parses the JSON and **drops any id that wasn't a candidate**, so made-up items are impossible.
- It saves the assistant message, then returns `{messageId, match, sourceItemIds, closestItemIds}`.
- **The app renders sources from the database, not from the model:** notes from `content/main.noteText` (verbatim, FR-27), others as cards.
- 10 sources are shown, then "Show more" (D7). With `match = none`, the app shows the dimmed "Closest things you have" section with the caption *Not a direct match*, as in MASTER 3.6.
- If the AI quota is exhausted, recall replies with a clear in-chat error ("Mimmo's AI limit is used up for today — try again later"); nothing is queued for chats.

---

## 10. PWA frontend

- **Stack:**
  - Vite + React + TypeScript and React Router.
  - Firebase JS SDK: Auth, Firestore with `persistentLocalCache`, Storage, Functions.
  - `lucide-react` icons; plain CSS on top of `tokens.css`.
  - `vite-plugin-pwa` for the manifest and service worker.
- **Visuals:** entirely from MASTER.md and tokens. No raw colour values in components; manifest colours take the values of `--bg`.
- **Online-only (FR-5):** the service worker caches only the app shell, so the app opens fast. Data needs a connection. When there's no connection, saving shows the MASTER 3.2 offline error.

### 10.1 Routes (every item and chat has a URL; Back always works)

| Route | Screen (MASTER section) | Data |
|---|---|---|
| `/signin` | Sign-in (3.7) | Auth |
| `/` | Home (3.1) | latest 3 `items` cards |
| `/?capture` | Capture sheet over Home (3.2) | `capture` callable, Storage upload |
| `/library?type=…` | Library (3.3) | live `topics` + `items` cards, grouped and filtered in the app |
| `/item/:id` | Item detail (3.5) | card + `content/main`; `updateItem`, `deleteItem`, `retryItem`, `capture` (add content) |
| `/chats` | Chats history (3.6) | `chats` by `updatedAt` desc |
| `/chat/:id` | Chat (3.6) | live `messages`; `recall` stream |

- The Home ask bar calls `recall` without `chatId`, then navigates to `/chat/:id`. This is the only way to start a chat.
- Library grouping follows MASTER 3.3 exactly:
  - "Not sorted yet" holds items with no `topicIds`.
  - Sections are ordered by `lastItemAt`; items newest first.
  - An item appears under every one of its topics.
  - A type filter hides empty sections.
- Desktop drag-and-drop: the whole window is a drop zone; files upload to `uploads/`, then go to `capture`.

### 10.2 Sign-in and staying signed in (D15)

- Google provider.
- **Popup on desktop; redirect when running as an installed iPhone app** (`display-mode: standalone`). Popups are unreliable there.
- `authDomain` is set to the Hosting domain (`<project>.web.app`), so the sign-in handler runs on the same site as the app.
- Persistence: IndexedDB (stays signed in).
- A non-owner account sees "This Mimmo is private." and is signed out.
- The iPhone home-screen app keeps its own storage, separate from Safari, so you sign in once inside the installed app.
- **Top technical risk (§16):** this is tested on your iPhone before anything else is built on top of it.

---

## 11. Apple Shortcut "Save to Mimmo"

Settings: Show in Share Sheet; accepts **URLs, Images, PDFs, Text**.

1. **Receive** Shortcut Input. If empty, stop with "Nothing to save".
2. **Set** `key` to the ingest secret (text). This is the only secret on the phone.
3. **If** input is a URL:
   1. If the URL contains `instagram.com` or `tiktok.com`, **Get Clipboard**, otherwise use empty text (FR-1a; the clipboard is never sent for other links).
   2. **Get Contents of URL**: POST `/api/ingest`, header `X-Mimmo-Key: key`, Form body `url`, `text`.
4. **If** input is a PDF: POST with Form body `file`.
5. **If** input is images:
   1. Count them (N).
   2. Repeat with each: **Convert Image** to JPEG, **Resize Image** to longest edge 2048 px.
   3. POST with `file`, `partIndex`, `totalParts = N`, plus `itemId` from the first reply on later rounds (§6.6).
6. **If** input is text only: POST with `text`.
7. **Show Notification** with the reply's `message` ("Saved to Mimmo" / "Already saved on 3 Dec").
8. If the request fails or there's no connection, **Show Alert** "Couldn't save — check your connection and try again" (FR-5).

Distributed to the owner as an iCloud link, with the key filled in during setup. Changing the key = new secret version + edit one action in the Shortcut.

---

## 12. Security (PRD §7.3)

- **Single owner:**
  - `OWNER_UID` is a deploy parameter, also written into the security rules at deploy.
  - Every function checks it: the ID token's uid for callables, the ingest key for `ingest`.
- **Firestore rules:** read `items`, `items/*/content`, `topics`, `chats`, `chats/*/messages` only if `request.auth.uid == OWNER_UID`. **All writes go through functions**, so the client cannot write. `itemIndex`, `dedupe` and `tidyLog` are not readable at all.
- **Storage rules:**
  - Owner can read `items/**`.
  - Owner can write only `uploads/{OWNER_UID}/**`, with size < 25 MB and content type PDF/image.
  - Everything else is denied.
- **Secrets (Secret Manager):** `GEMINI_API_KEY` (from the separate no-billing project, restricted to the Generative Language API) and `INGEST_KEY` (32 random bytes). Neither is ever shipped to the PWA. The Firebase web config in the PWA is public by design and grants nothing without the rules.
- **Rules tests** run in the emulator (§14): an anonymous user and another account must be denied everywhere.
- Deferred to v2 (PRD backlog): App Check, rate limiting, rotating save-only key, blocking non-owner account creation.

---

## 13. Cost and quotas

Researched December 2026. Google no longer publishes Gemini free-tier numbers; the figures below are readings reported from AI Studio and are re-checked in AI Studio's rate-limit page once the Gemini project exists.

| Service | Free allowance (relevant part) | Mimmo at personal volume |
|---|---|---|
| Gemini generation, **Flash-Lite** | ~15 requests/min, ~500/day (reported) | 1 per item + 1 per question + 1 per week for tidy-up |
| Gemini Flash (not used) | ~5/min, ~20/day (reported) | why D3 moved to Flash-Lite |
| Gemini embedding | ~100/min, ~1,000/day (reported) | 1 per item + 1 per question |
| YouTube via Gemini | 8 hours of video/day on free tier | low media resolution |
| Firestore (default DB) | 50k reads, 20k writes, 20k deletes/day; 1 GiB | Library open ≈ 1 read per item. With 2,000 items and a few opens a day: well under |
| Cloud Storage (us-central1, D18) | 5 GB stored, 100 GB/month outbound from North America | photos ≈ 0.5–1 MB after resize; PDFs few MB |
| Cloud Functions / Cloud Run | 2M invocations, generous CPU/memory free tier | tiny |
| Cloud Tasks | 1M operations/month | tiny |
| Cloud Scheduler | 3 jobs per billing account | 2 jobs |
| Secret Manager | 6 active versions, 10k accesses/month | 2 secrets |
| Artifact Registry | 0.5 GB | deploy images auto-deleted after 1 day (`firebase functions:artifacts:setpolicy`) |
| Firebase Hosting | 10 GB storage, 360 MB/day transfer | tiny |

Guards: the €1 budget email alert on the Firebase project. The Gemini project has no billing account, so it cannot be charged. Model IDs in `shared/config.ts`: generation = latest stable **Flash-Lite** (currently listed as `gemini-3.5-flash-lite`, confirmed on Google's models page at build time); embedding = `gemini-embedding-2` at 768 dimensions.

**Accepted (PRD §7.4):** on the free tier Google may use submitted content to improve its products.

Sources: [Gemini models](https://ai.google.dev/gemini-api/docs/models) · [Gemini rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) · [free-tier readings, Nov 2026](https://infro.io/blog/gemini-api-rate-limits-and-free-tier-by-model-read-26-nov-2026) · [video understanding](https://ai.google.dev/gemini-api/docs/video-understanding) · [Gemini Embedding 2](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/models/gemini/embedding-2) · [Firestore vector search](https://firebase.google.com/docs/firestore/vector-search) · [Storage free tier regions](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024) · [Artifact cleanup](https://firebase.google.com/docs/functions/manage-functions) · [callable streaming](https://firebase.google.com/docs/functions/callable) · [redirect sign-in best practices](https://firebase.google.com/docs/auth/web/redirect-best-practices)

---

## 14. Testing

- **Unit (Vitest):**
  - URL normalisation and type detection: a table of real-world links.
  - De-dupe keys.
  - Language rule applied to fixtures.
  - Library grouping and filtering.
  - Rank fusion.
  - `<<<SOURCES>>>` stream parsing, including a delimiter split across chunks.
  - Source-id validation.
- **Emulator integration (D5):** Firestore, Storage, Functions, Auth and Tasks run locally with Gemini replaced by a fake that returns fixed JSON. Covers:
  - ingest → process → ready;
  - duplicates;
  - needs_content → content added;
  - quota → queued → retry;
  - 3 failures → failed;
  - edit → re-process;
  - delete clean-up;
  - security rules (owner allowed; anonymous user and other account denied).
- **Live acceptance (real project, real Gemini, about 60 AI calls):** `tests/acceptance/` seeds the items for each test through the real `ingest`, waits for `ready`, asks the questions and checks the answers.

| Test | Checked by |
|---|---|
| AT-1 pastry reels | answer names the seeded shops with city; sources are the reel items |
| AT-2 notes about god | all 4 note ids in sources; rendered text equals `noteText` byte for byte |
| AT-3a / AT-3b paper | paper in sources / `match = none`, no invented ids, closest labelled |
| AT-4 book cover | entity `{book, title, author}` from the photo; recall finds it |
| AT-5 Italian question | English item found; answer language detected as Italian |
| AT-6 shared twice | second reply `duplicate` with the date; one item only |
| AT-7 / AT-7b reel link | `needs_content` without text; with text: type `instagram_reel`, `extractedText` = text, shown in recall as a reel source card |
| AT-8 ~20 mixed items | owner reviews the Library sections (subjective; manual) |

Each check that involves judgement (AT-1, AT-5, AT-8) also gets a quick manual look by the owner.

---

## 15. Operations

- **Deploy from this PC** with the Firebase CLI: `firebase deploy` (Hosting, Functions, rules, indexes). No CI pipeline.
- **Logs:** Cloud Logging (Firebase console → Functions → Logs). Claude reads them when something's off; the owner only ever sees in-app badges (D16).
- **Code history:** local git in the Mimmo folder (D4). Risk accepted: if the PC is lost, the code is rebuilt from PRD/TDD; the data is unaffected. Adding GitHub later is one step and keeps the history.
- **Model changes:** edit `shared/config.ts`, deploy. Changing the embedding model or size requires re-embedding every item; `functions/scripts/reembed.ts` does it within the daily quota.

---

## 16. Risks and open questions

| Risk | Mitigation |
|---|---|
| **Google sign-in inside the iPhone home-screen app** has a long history of breaking (popups blocked, redirect freezes) | Redirect in standalone mode + same-domain auth handler (§10.2). Tested on your iPhone first. Fallback if it still fails: sign in once in Safari and use Mimmo from Safari's bookmark on iPhone, while the Shortcut keeps working regardless |
| Gemini free-tier limits change or shrink further | One config file; queued items finish later. If Flash-Lite drops too, options are Gemma models on the same free tier (higher daily limit, weaker on images/PDFs) or the paid tier (~€1–3/month, PRD backlog) |
| Long YouTube videos exceed the per-minute token allowance | Low media resolution; very long videos may end `failed` with "Too long to process", and the owner can paste a description instead |
| Stale clipboard attached to a reel (text copied for something else) | The Shortcut only reads the clipboard for Instagram/TikTok links; the owner can fix the text on the item (re-processed, D11) |
| iOS Shortcut multipart quirks | One file per request; behaviour verified on the owner's iOS version during setup |
| Library load grows with item count | Fine to a few thousand items with the local cache; beyond that, switch to paged sections |
| Free-tier content used for training | Accepted (PRD §7.4) |

**Out of scope here:** build stages / order of work (separate implementation-plan session). **v2:** Delete chat (D13), trash/undo delete (D14), GitHub backup (D4), plus the PRD §11 backlog.

---

## 17. Traceability

| PRD | TDD | | PRD | TDD |
|---|---|---|---|---|
| FR-1, FR-1a, FR-2 | §6.1, §11 | | FR-16, FR-16a | §5.1 `sourceUrl`, §9.3 |
| FR-3, FR-4 | §6.1, §10.1 | | FR-16b | §7.1 youtube |
| FR-5 | §10, §11 step 8 | | FR-17–FR-19 | §7.2, §7.3 |
| FR-6 | §6.5 | | FR-20, FR-21 | §8 |
| FR-7 | §7.2, §7.4 | | FR-22, FR-23 | §10.1 Library |
| FR-8 | §7.5 | | FR-25 | §5.2, §10.1 item |
| FR-9 | §7 queue settings | | FR-26 | §9, §5.5 |
| FR-10 | §7.5 quota | | FR-27 | §9.3 |
| FR-11 | §7.6 | | FR-28 | §9.2 |
| FR-12, FR-13 | §6.4, §7.1 | | FR-29 | §9.2, §9.3 |
| FR-14 | §5.8 | | FR-30 | §9.1 |
| FR-15 | §6.4, §6.7 | | AT-1…AT-8 | §14 |
| NFR-1…NFR-7 | §6, §7.5, §7, §10, §15, §12, C1 | | | |
