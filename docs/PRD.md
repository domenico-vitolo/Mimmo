# Mimmo — Product Requirements Document

| | |
|---|---|
| **Product** | Mimmo — personal "second brain" |
| **Owner / sole user** | You (single user, private, not distributed) |
| **Status** | Draft v1.3 — visuals defer to the design system; agreed scope for Version 1 (reels/TikToks captured manually; Library grouped by topic) |
| **Date** | 2026-12-07 |
| **Builder** | Claude (all code, setup and maintenance); owner has no programming experience |

---

## 1. Problem & goal

Useful information arrives scattered across many places: thoughts typed into Obsidian, reels and TikToks with recommendations, PDFs sent by friends, photos of books, web articles. Today there is no single place to drop all of it, and no way to get it back by simply asking.

**Goal:** one private app, on iPhone and Windows PC, where:

1. **Saving anything takes one tap** (or one drag-and-drop on the PC).
2. The app **understands the content automatically** — the text in a photo, the content of a PDF, a web article, a YouTube video. For reels and TikToks in v1, the owner supplies the text (copied from Meta AI in the app) and Mimmo understands it from there.
3. You can **ask in plain language** ("do I have good pastry shops saved?") and get a **written answer first, then the sources**.

Mimmo replaces Obsidian as the single home for raw notes, on both phone and computer.

---

## 2. Users & constraints

- **One user only.** No sign-up, no sharing, no multi-user features.
- **iPhone** (no paid Apple Developer account — the $99/yr fee is ruled out) and **Windows PC**.
- **Not published** on any app store.
- **Running cost target: €0.** A card is on file for Firebase, with a **€1 email budget alert** (alert only, no automatic cap — accepted by the owner).
- **Languages:** notes and content are mixed Italian and English (reels may also be in other languages, e.g. German).
- Owner does not code: the solution must be low-maintenance, with as few moving parts as possible.

---

## 3. Platform decisions

| Need | Solution | Why |
|---|---|---|
| App on iPhone without paying Apple | **Progressive Web App (PWA)** added to the iPhone home screen | Free, no 7-day re-signing, behaves like an app |
| App on Windows | **Same PWA**, installed from Chrome/Edge | One codebase for both devices |
| One-tap share from Instagram/TikTok/WhatsApp/Photos/Safari on iPhone | **Apple Shortcut "Save to Mimmo"** in the Share Sheet | PWAs cannot appear in the iOS Share Sheet; Shortcuts can, for free |
| Capture on PC | Inside the PWA: text box + drag-and-drop + paste a link | Owner confirmed this is enough (no global hotkey in v1) |
| Reel / TikTok content | **Manual in v1:** owner copies the text Meta AI (or similar) gives about the video, then shares the link | Instagram/TikTok block automated downloads from cloud servers; avoiding a downloader removes the riskiest, most fragile part of the system |

---

## 4. Scope — Version 1

### 4.1 Content types that can be saved

| Type | How it arrives | What gets extracted |
|---|---|---|
| **Text notes** | Typed in the web app (phone or PC) | Full text kept verbatim; title, summary, topics |
| **Instagram reels** | Copy the reel's text (e.g. from Meta AI in Instagram), then share the link via Shortcut — the Shortcut sends link + copied text together. On PC: paste link + text in one box | Title, summary, key entities (places, books, products…) and topics from the supplied text; link kept to reopen the reel |
| **Instagram photo posts & carousels** | Save the images (or screenshots) and share them via Shortcut, optionally with copied text; or same as reels (link + copied text) | Text read from every image, image descriptions, entities |
| **TikToks** | Same as reels (link + copied text) | Same as reels |
| **YouTube videos** | Share link | Gemini watches the public video directly from its link: transcript/summary, entities |
| **PDFs** (e.g. scientific papers) | Share file via Shortcut, or drag-and-drop on PC | Title, authors, abstract/summary, key concepts, full text for search |
| **Photos & screenshots** | Share from Photos via Shortcut, or drag-and-drop | Text read out of the image (OCR), description, entities (e.g. a book title and author from a book cover) |
| **Web links / articles** | Share link | Page title, main text, summary, entities |

### 4.2 Out of scope for v1 (candidates for v2)

- Quick-note Shortcut / Siri ("Hey Siri, quick note")
- Markdown / zip export of everything
- Voice memos
- Global desktop hotkey / native desktop app
- Extra security hardening (2-Step Verification reminder, save-only rotating key, rate limiting)
- Offline capture queue
- To-do / done status, reminders, notifications
- Importing the existing Obsidian vault (explicitly **not wanted**)
- Manual folders or manual topic management
- Automatic download and analysis of Instagram/TikTok videos and posts (see 5.3 and the v2 backlog)

---

## 5. Functional requirements

### 5.1 Capture

- **FR-1** — On iPhone, a Shortcut named **"Save to Mimmo"** appears in the Share Sheet and accepts: URLs, PDFs, images (single or multiple).
- **FR-1a** — When the shared URL is an Instagram or TikTok link, the Shortcut also takes the **text currently on the clipboard** (e.g. the Meta AI description just copied) and sends it with the link in the same request. If the clipboard holds no text (or only the same link), the item is saved as `needs_content` (see FR-15).
- **FR-2** — The Shortcut sends the content to Mimmo's backend authenticated with a **secret key** stored inside the Shortcut, and shows a short confirmation ("Saved to Mimmo") or a clear error. (Inside the web app the same confirmation is a toast with a check icon in `--success`, per the design system.)
- **FR-3** — In the web app (phone and PC) the user can: write a text note, paste a link (optionally together with text about it in the same box), drag-and-drop or pick a file (PDF/image).
- **FR-4** — Saving is **one action**. The user is never asked to fill in a title, tags or topics.
- **FR-5** — **Online only.** If there is no connection, the Shortcut/web app shows an error and the user retries later.
- **FR-6 — Duplicate detection.** If the same link (normalized URL) or the same file (content hash) is saved again, Mimmo does not create a duplicate and replies "Already saved on <date>", linking to the existing item.

### 5.2 Automatic processing

- **FR-7** — Every saved item is processed automatically by AI (Gemini). It extracts:
  - title
  - short summary
  - full text / transcript (as applicable)
  - **entities** (places with city, books with author, papers with authors, products, people…)
  - **topics** (see 5.4)
  - language
  - an embedding for semantic search

  Language of AI-written text: titles and summaries are in Italian or English when the content is in one of those; content in any other language (e.g. German) gets an English title and summary. The original text is always kept verbatim. Topic names are always in English.
- **FR-8** — Item lifecycle states: `processing` → `ready`, or `needs_content` / `queued` / `failed`. Items are visible in the library immediately, with their state shown.
- **FR-9 — Processing time.** Text notes, reels and TikToks (which arrive as text) are searchable within seconds. Other items are searchable within about 1 minute.
- **FR-10 — Free-tier limits.** If Gemini's free-tier limit is reached, items move to `queued` and are retried automatically later. **No item is ever lost.**
- **FR-11** — The owner can **edit** an item (title, note text, extracted content) and **delete** it. Corrections are optional; nothing requires review.

### 5.3 Reels, TikToks, carousels — manual capture in v1

Instagram and TikTok block automated downloads from cloud servers, so v1 **does not download or watch** their videos. The owner supplies the content.

- **FR-12** — The owner gets the reel's/TikTok's content from inside the app (e.g. asks Meta AI in Instagram to transcribe and describe it), copies that text, and shares the link to "Save to Mimmo" (see FR-1a). On PC, link and text are pasted together.
- **FR-13** — Mimmo recognises the Instagram/TikTok link, sets the item type to `instagram_reel` / `instagram_post` / `tiktok` (**not** `note`), and stores the supplied text as the item's `extractedText` (its transcript). Title, summary, entities and topics are extracted from that text, so e.g. shop names mentioned in it are findable.
- **FR-14 — Media retention.** No video is ever downloaded or stored. Images the owner shares (carousel images, screenshots) are **kept**, because they are small.
- **FR-15 — Missing content.** If a reel/TikTok link arrives without text:
  - the item is still saved with its link and marked **Needs content** (status badge: `triangle-alert` icon + label in `--warning`, see design system);
  - the owner can complete it later by pasting text or sharing screenshots onto the same item;
  - the added material is processed and attached to the same item.
- **FR-16** — The original link is always kept, so the reel/post can be reopened in Instagram/TikTok.
- **FR-16a** — In recall answers, reels/TikToks appear as **sources with title and link** (compact source card with the `clapperboard` type icon), not quoted word for word — the supplied text is source material, not the owner's own note (see FR-27).
- **FR-16b — YouTube** stays automatic: Gemini watches public YouTube videos directly from their link, with no download.

### 5.4 AI-managed topics

- **FR-17** — Every item belongs to **one or more topics**. Example: a Vienna pastry reel → `Pastry shops › Vienna` and `Travel › Vienna`.
- **FR-18** — The hierarchy has **at most 2 levels**: topic › subtopic.
- **FR-19** — At save time the AI **reuses existing topics** whenever possible, and creates new ones only when needed. This avoids near-duplicates such as "Pastry", "Pastries", "Bakeries".
- **FR-20** — A **weekly automatic tidy-up** job:
  - merges duplicate topics;
  - splits topics that have grown large into subtopics;
  - renames unclear topics.
- **FR-21** — The owner never manages topics manually.

### 5.5 Library (browsing)

- **FR-22** — **Library grouped by topic:** the Library is organised directly by the AI topics.
  - Each **topic** is a section title (with its item count), followed by the items that belong to the topic itself.
  - Each **subtopic** follows as a smaller section titled `Topic / Subtopic`, with its own items.
  - Inside every section, items are listed newest first; each shows a thumbnail (photo, PDF first page, YouTube) or else its type icon, title, type · date and a status badge if not ready.
  - An item that belongs to several topics appears under each of them.
  - Topic sections can be collapsed.
  - Items that have no topic yet (`processing`, `queued`, `needs_content`, `failed`) appear at the top in a **"Not sorted yet"** section, so nothing is hidden (see FR-8).
- **FR-23** — **Filters** by content type (notes, reels, TikToks, YouTube, PDFs, photos, links). Filtering keeps the topic grouping and hides topics with no matching items.
- **FR-24** — *(Merged into FR-22: the grouped Library replaces a separate topic tree.)*
- **FR-25** — **Item detail page:**
  - notes are shown in full, verbatim;
  - other items show summary, transcript or extracted text, entities, original link, and the stored file or thumbnail (reels/TikToks have no thumbnail in v1; they show a type icon).

### 5.6 Recall (ask in plain language)

- **FR-26** — Recall is a **chat**. The owner asks a question, phrase or keywords, and can follow up ("only the ones in Naples", "show me the second note in full").
- **FR-27** — **Answer format:** a written answer comes first, then the sources.
  - **Notes** used as sources are shown **word for word** (never paraphrased).
  - **Reels, TikToks, YouTube, PDFs, photos and links** appear as links or previews (thumbnail and title) that open the item or the original.
- **FR-28 — Cross-language.** Questions and content can be in any language mix. An Italian question finds English items and vice versa. **The answer is written in the language of the question.**
- **FR-29 — Honesty.**
  - If nothing truly matches, the answer says clearly **"Nothing saved on this."** It may then show a dimmed **"Closest things you have"** section captioned *Not a direct match*.
  - The answer must **never invent** items, names or facts that are not in the saved content.
  - Every claim in the answer is grounded in the listed sources.
- **FR-30** — Retrieval combines **semantic search** (embeddings), **keyword search** and **entity/topic matching**. This makes questions like "pastry shops" work even when the reel only says "Konditorei" or "pasticceria".

---

## 6. Example interactions (reference behaviour)

Markers like `[reel]`, `[note]`, `[pdf]` stand for the type icons defined in the design system (`clapperboard`, `sticky-note`, `file-text`); the app shows icons, never emoji.

**Use case 1 — Pastry shops**
> **You:** Recall me if I have some good pastry shops saved
> **Mimmo:** Yes, here are 3 pastry shops from your saved reels: **Pastry 1**, **Pastry 2**, **Pastry 3** (all in Vienna).
> Sources: [reel] reel link 1 · [reel] reel link 2

**Use case 2 — Thoughts about god**
> **You:** Recall my thoughts about god
> **Mimmo:** *Short summary of the recurring ideas across your notes…*
> Your notes (verbatim):
> [note] *Note 1, 14 Feb 2026 — full exact text*
> [note] *Note 2, 3 Mar 2026 — full exact text*
> [note] … (all 4)

**Use case 3 — Possibly nothing**
> **You:** Recall some papers about zero-sum thinking
> **Mimmo (match):** You have 2 papers on this: … (PDF links)
> **Mimmo (no match):** Nothing saved on this. Closest things you have: [pdf] *paper on game theory and cooperation* (not specifically about zero-sum thinking).

---

## 7. Architecture

```
iPhone Share Sheet ──► Apple Shortcut "Save to Mimmo" ──(HTTPS + secret key)──┐
                                                                              ▼
PWA (phone + PC) ──(Firebase Auth: Google)──► Firebase ───────────────────────────────
                                              │ Cloud Functions (ingest, process,      │
                                              │   recall, weekly topic tidy-up)        │
                                              │ Firestore (items, topics, chats,       │
                                              │   embeddings + vector search)          │
                                              │ Cloud Storage (PDFs, images,           │
                                              │   thumbnails; no videos)               │
                                              │ Hosting (serves the PWA)               │
                                              └──────────────┬─────────────────────────┘
                                                             │ API key
                                                             ▼
                                         Gemini API — FREE tier, in a SEPARATE Google
                                         Cloud project with NO billing (never charged)
```

### 7.1 Components

| Component | Technology | Notes |
|---|---|---|
| Web app (PWA) | Static web app on **Firebase Hosting** | Installable on iPhone home screen and Windows; responsive |
| Auth | **Firebase Authentication — Google sign-in** | Only the owner's Google account is allowed |
| Database | **Cloud Firestore** | Items, topics, chat history; native **vector search** for embeddings |
| File storage | **Cloud Storage for Firebase** (~5 GB free allowance) | PDFs, images, carousel images, thumbnails. No videos are kept |
| Backend logic | **Cloud Functions** (language chosen by Claude; no media downloader needed in v1) | `ingest` (HTTPS, used by the Shortcut and the web app); `process` (triggered per new item); `recall` (chat); `tidyTopics` (weekly schedule); queue retry |
| Media download | **None in v1.** Reels/TikToks arrive as text from the owner; YouTube is read by Gemini from its link | Removes the most fragile component; automatic download is a v2 candidate |
| AI | **Gemini API (free tier)**: multimodal model for video/images/PDFs/answers + embedding model | **Must live in a separate Google Cloud project without billing.** Free vs. paid tier is decided per project, so a key inside the billed Firebase project would be charged |
| Phone capture | **Apple Shortcut** in the Share Sheet | Distributed to the owner via iCloud link; holds the secret key |

### 7.2 Data model (simplified)

**`items`**

| Field | Description |
|---|---|
| `id` | Item identifier |
| `type` | `note \| instagram_reel \| instagram_post \| tiktok \| youtube \| pdf \| image \| link` |
| `status` | `processing \| ready \| queued \| needs_content \| failed` |
| `createdAt`, `updatedAt` | Timestamps |
| `sourceUrl`, `normalizedUrl`, `contentHash` | For opening the original and detecting duplicates |
| `title`, `summary` | AI-generated |
| `noteText` | Verbatim; notes only |
| `extractedText` | Transcript, OCR or PDF text; for reels/TikToks, the text supplied by the owner |
| `entities[]` | `{ kind: place\|book\|paper\|product\|person\|other, name, details (e.g. city, author) }` |
| `topicIds[]` | Topics the item belongs to |
| `language` | Detected language |
| `embedding` | Vector for semantic search |
| `files[]` | Storage paths: images, PDF, thumbnail |

**`topics`**

| Field | Description |
|---|---|
| `id` | Topic identifier |
| `name` | Topic name |
| `parentId` | `null` for a top-level topic |
| `itemCount` | Number of items |
| `createdAt`, `updatedAt` | Timestamps |

**`chats`**

| Field | Description |
|---|---|
| `id` | Chat identifier |
| `messages[]` | `{ role, text, sourceItemIds[] }` |
| `createdAt` | Timestamp |

### 7.3 Security (v1 baseline)

- Sign-in with Google. **Only the owner's account (allow-listed UID) can use the web app.**
- **Firestore and Storage security rules deny every request that is not from the owner's account.** This is baseline, not an optional extra: without it the data would be readable by anyone who found the app's address.
- The `ingest` endpoint used by the Shortcut requires the **secret key**.
- API keys and secrets live only in backend configuration, never in the PWA code.
- Additional hardening is deferred to v2 (see 4.2).

### 7.4 Cost

| Service | Expected cost | Guard |
|---|---|---|
| Firebase (Blaze pay-as-you-go: Firestore, Storage, Functions, Hosting, Auth) | €0 (within the free allowance at personal volume) | **€1 budget email alert** (alert only, no automatic cap; owner accepted this) |
| Gemini API | €0 (free tier) | Separate project with no billing, so it cannot be charged |

**Accepted trade-off:** on the Gemini free tier, Google may use submitted content to improve its products. This includes personal notes, e.g. on religion. Switching to the paid tier later is a configuration change.

---

## 8. Non-functional requirements

- **NFR-1 Simplicity:** saving is one tap. No mandatory forms anywhere.
- **NFR-2 Reliability:** an item, once accepted by `ingest`, is never lost. Failures are visible in the library with their state.
- **NFR-3 Speed:**
  - Notes, reels and TikToks are searchable within seconds; other items within about 1 minute (excluding free-tier queueing).
  - Recall answers in a few seconds.
- **NFR-4 Mobile-first UI:** comfortable on an iPhone screen and usable on desktop.
- **NFR-5 Low maintenance:** managed services only. No servers to patch.
- **NFR-6 Privacy:** single-user access enforced on the backend (see 7.3).
- **NFR-7 Visual design:** [design-system/mimmo/MASTER.md](design-system/mimmo/MASTER.md) (tokens in `tokens.css`) is the source of truth for colours, palette, icons, typography and layout. Dark mode only. Where this PRD and the design system disagree on anything visual, the design system wins.

---

## 9. Acceptance tests — "Version 1 works when…"

| # | Setup | Question | Expected |
|---|---|---|---|
| AT-1 | 2–3 reels about pastry shops (e.g. Vienna, Naples) saved via the Share Sheet with their Meta AI text copied | "Recall me if I have some good pastry shops saved" | Written answer naming the shops (with city), followed by the reel links |
| AT-2 | 4 notes about god/religion (some Italian, some English) | "Recall my thoughts about god" | Short summary, followed by **all 4 notes verbatim** |
| AT-3a | A PDF paper on zero-sum thinking saved | "Recall some papers about zero-sum thinking" | The paper is listed with title and link |
| AT-3b | No such paper saved | Same question | "Nothing saved on this", plus any labelled closest matches; nothing invented |
| AT-4 | Photo of a book cover saved | "Which books did I want to read?" | The book (title, author) is found from the photo alone |
| AT-5 | English reel/article saved | Question asked in Italian | The item is found; the answer is in Italian |
| AT-6 | Same reel shared twice | — | Second share replies "Already saved on <date>"; no duplicate |
| AT-7 | Instagram reel link shared with nothing copied | — | Saved as **Needs content** with its link; adding screenshots or pasted text completes it |
| AT-7b | Instagram reel link shared right after copying Meta AI's text | — | Saved as a reel (not a note), with the text as transcript, entities extracted, link kept; appears in recall as a reel source card (title + link) |
| AT-8 | ~20 mixed items saved | Open the library | The Library shows sensible AI topic sections, each with its items and `Topic / Subtopic` sub-sections, without manual work |

---

## 10. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Instagram/TikTok block automated downloads | Reels can't be read automatically | Avoided in v1: owner supplies the text (Meta AI) with the link; "needs content" if text is missing; link always kept |
| Meta AI text is incomplete or slightly wrong | A shop name or detail may be missed | Owner can edit the item (FR-11) or add screenshots; recall only states what the saved text says |
| Gemini free-tier limits or terms change | Processing delayed, or the free tier ends | Queue and retry; switching to the paid tier is a config change (likely €1–3/month) |
| Free-tier data used by Google for training | Privacy of personal notes | Accepted by owner; documented; upgrade path to the paid tier |
| Firebase charges beyond the free allowance | Unexpected cost | €1 email alert; no videos stored; personal volume is far below the free limits. **No automatic cap** (owner's choice) |
| iOS limits on PWAs/Shortcuts change | Capture flow breaks | Shortcut is simple and easy to rebuild; web-app capture remains as a backup |
| AI topic structure drifts or gets messy | Library is harder to browse | Weekly tidy-up job; recall doesn't depend on topics being perfect |
| AI hallucinating in answers | Wrong recall | Answers are generated only from retrieved items; notes quoted verbatim; explicit "nothing found" rule |

---

## 11. Version 2 backlog (not committed)

1. Quick-note Shortcut / Siri / home-screen widget
2. Export everything to Markdown (notes verbatim + other items as entries + files in a zip)
3. Voice memos (speak → transcribed note)
4. Global desktop hotkey (native wrapper around the PWA)
5. Extra security: Google 2-Step Verification, save-only rotating Shortcut key, rate limiting
6. Offline capture queue
7. Optional automatic Firebase billing kill-switch
8. Switch Gemini to the paid tier for data privacy
9. Automatic Instagram/TikTok capture: try a server download, grab caption + thumbnail from the public preview, accept the video file from Instagram's own Download button, or a PC helper that downloads via the home connection
10. Delete a chat from the Chats history
11. Trash / undo for deleted items (v1 deletes permanently after a confirmation)
12. Back up the code to a private GitHub repository (v1 keeps local git history only)

---

## 12. One-time setup the owner will need to do

Claude will guide each step.

1. Create a **Firebase project** with your Google account, switch it to the pay-as-you-go (Blaze) plan with your card, and set the **€1 budget alert**.
2. Create a **separate Google Cloud project with no billing**, and get a **Gemini API key** from Google AI Studio in that project.
3. On iPhone: open the **"Save to Mimmo" Shortcut** link that Claude provides, add it, and allow it in the Share Sheet.
4. Open the Mimmo web address:
   - **iPhone:** in Safari → Share → *Add to Home Screen*.
   - **PC:** in Chrome/Edge → *Install app*.
5. Sign in with Google on both devices.
