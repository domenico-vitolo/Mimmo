# Mimmo — Design System (MASTER)

Source of truth for every Mimmo screen. Page-specific overrides, if ever needed, go in `pages/<page>.md`.
Tokens live in [tokens.css](tokens.css). A clickable mock is in [preview.html](preview.html).

**Owner decisions (2026-12-07):** clean & neutral style · dark mode only · Home layout as written by the owner (section 3.1).

---

## 1. Foundations

### Mood
Apple-Notes-like calm. Native feel on iPhone and Windows, content first, almost no chrome. Dark only: `color-scheme: dark`, no light theme.

### Colour
| Token | Value | Use |
|---|---|---|
| `--bg` | `#0A0A0B` | App background (near-black, OLED-friendly) |
| `--surface` | `#161618` | Cards, list rows, inputs |
| `--surface-2` | `#1F1F22` | Pressed/elevated, sheets, user chat bubble |
| `--border` | `#2A2A2E` | Hairlines, card outlines |
| `--text` | `#F5F5F7` | Primary text |
| `--text-2` | `#A1A1A6` | Secondary text, meta lines |
| `--text-3` | `#8E8E93` | Placeholders, hints |
| `--accent` | `#0A84FF` | Links, primary button, focus ring, the "." in the wordmark |
| `--success` | `#30D158` | Saved, ready |
| `--warning` | `#FFD60A` | Needs content, queued |
| `--danger` | `#FF453A` | Failed, delete |
| `--accent-soft` | `rgba(10,132,255,.14)` | Tinted icon tile (Capture card) |
| `--warning-soft` | `rgba(255,214,10,.12)` | Needs-content banner, warning badges |
| `--on-accent` | `#FFFFFF` | Text/icons on `--accent` (Save, send) |
| `--surface-3` | `#2C2C2E` | Toasts (sits above sheets) |
| `--border-strong` | `#3A3A3C` | Toast outline, dashed Capture card outline |
| `--handle` | `#48484A` | Sheet grab handle |
| `--bar` | `rgba(22,22,24,.92)` | Translucent mobile tab bar (`--surface` + blur) |
| `--scrim` | `rgba(0,0,0,.6)` | Backdrop behind sheets/dialogs |

Rules: every text/background pair ≥ 4.5:1, with one accepted exception: `--on-accent` on `--accent` (white on Apple blue, ≈ 3.7:1) is kept for primary buttons and the send button (owner decision 2026-12-07). Keep those labels ≥ 15px semibold and never use `--accent` as a background for body text. Status is never colour-only (icon + label). No raw hex in components; use tokens. This table is the complete palette: a colour not listed here is not used (other docs, including the PRD, defer to it).

### Typography
System stack: `-apple-system, "SF Pro Text", "Segoe UI Variable", "Segoe UI", Inter, sans-serif`. No web-font download.

| Role | Size / weight |
|---|---|
| Wordmark, display | 34 bold |
| Page title | 28 bold |
| Library topic header | 22 bold |
| Section header | 20 semibold |
| Body | 17 regular, line-height 1.5 |
| Meta | 15 regular, `--text-2` |
| Chip / label (minimum) | 13 medium |

Wordmark: lowercase **mimmo** followed by an accent-coloured **.**

### Spacing & shape
4-pt grid: 4 / 8 / 12 / 16 / 24 / 32 / 48. Radius 12 (rows, inputs), 16 (cards), pill (chips, buttons). No shadows; separation by surface tone + 1px `--border`.

### Icons
Lucide SVG line icons, 20–24px, stroke 2, `--text-2` by default. **No emoji as UI icons.**

| Item type | Icon | Label |
|---|---|---|
| note | `sticky-note` | Note |
| instagram_reel | `clapperboard` | Instagram reel |
| instagram_post | `images` | Instagram post |
| tiktok | `music-2` | TikTok |
| youtube | `youtube` | YouTube video |
| pdf | `file-text` | PDF / Scientific paper |
| image | `image` | Photo |
| link | `link` | Web article |

| Status | Icon | Colour | Label |
|---|---|---|---|
| processing | spinner | `--text-2` | Processing… |
| needs_content | `triangle-alert` | `--warning` | Needs content |
| queued | `clock` | `--warning` | Queued |
| failed | `circle-x` | `--danger` | Failed |
| ready | — (no badge) | — | — |

### Motion
150 ms for presses/hover, 250 ms ease-out for sheets and page transitions. Recall: 3-dot typing indicator, then streamed text. `prefers-reduced-motion` → no animation.

---

## 2. Navigation
- **Mobile:** bottom tab bar, 3 tabs — **Home · Library · Chats**. Respects safe areas (`env(safe-area-inset-*)`).
- **Tab colours:** inactive icon + label `--text-3` (grey); active icon + label `--text` (white) — never blue. On desktop the active item also gets a `--surface` background.
- **Desktop (≥ 1024px):** same 3 items in a slim left sidebar; content max-width 720px centred (Library grid may go wider).
- Every item and chat has its own URL; browser back always works.

---

## 3. Screens

### 3.1 Home (owner's layout — two variants)
Building blocks:
- **Wordmark** **mimmo.** (phone only; on desktop it lives in the sidebar)
- **Heading** *What's on your mind?* — no subtitle.
- **Recently saved** + **View all →** (to Library). 3 rows: type icon, title, meta (*Instagram reel · Today*, *Note · Yesterday*, *Scientific paper · Yesterday*), status badge if not ready.
- **Capture something** card — *Write a note, paste a link or upload a file.* Opens the Capture sheet.
- **Ask bar** — large rounded field, placeholder *Ask your second brain anything...*, send button inside. Submit → starts a new chat with that question (the only way to start one); it then appears in the Chats tab.
- No suggested-query chips (removed by the owner to keep Home simple).

**Phone (< 1024px), top to bottom:** Wordmark → Heading → Recently saved → Capture something → **Ask bar pinned at the bottom**, just above the tab bar (thumb reach). The list scrolls underneath; a fade from transparent to `--bg` sits behind the bar. When the keyboard opens, the bar rides on top of it.

**Desktop (≥ 1024px), top to bottom:** Heading → Ask bar (inline) → Recently saved → Capture something. The whole window is also a drop zone (overlay: *Drop to save to Mimmo*).

### 3.2 Capture sheet
Bottom sheet on mobile, centred dialog on desktop. One multiline box (link, text, or link + text together). Buttons: **Attach file** (PDF/images, multiple) and **Save** (accent). Never asks for title/tags.
- Success → toast *Saved to Mimmo* with check icon.
- Duplicate → toast *Already saved on 3 Dec* + **Open**.
- Offline → inline error under the box: *No connection — try again.*

### 3.3 Library
Organised directly by topic (owner decision 2026-12-07). Top to bottom:
1. Title *Library*.
2. Type filter chips (All · Notes · Reels · TikToks · YouTube · PDFs · Photos · Links), scrollable row.
3. **Not sorted yet** (only if any): items with no topic yet — processing, queued, needs content, failed — each with its status badge.
4. **Topic sections**, one per top-level topic:
   - Header: topic name (22 bold) + item count (13, `--text-3`) + chevron; tapping the header collapses/expands the section (≥ 44px tall).
   - Items that belong to the topic itself, in a rounded list.
   - **Subtopic sub-sections**: smaller header (15 semibold) written `Topic / Subtopic`, the `Topic /` part in `--text-3`, count on the right; then its items in a rounded list.

Item row: thumbnail (photo, PDF first page, YouTube) or type icon (notes, reels, TikToks, links), title (one line, ellipsis), meta *Type · date*, status badge if not ready, chevron. No topic chips on rows (the section already says the topic).

Rules: items newest first inside each section; topics ordered by most recent item; an item in several topics appears under each; a type filter keeps the grouping and hides empty topics/sub-sections; if the filter leaves nothing, show *Nothing of this type yet.* Empty library points to Capture. Topics are read-only (managed by AI). Same single-column layout on desktop (max-width 960px).

### 3.4 (merged into 3.3 — the grouped Library replaces a separate topic tree)

### 3.5 Item detail
Header: back, `…` menu (Edit, Delete with confirm). Type icon + title, meta (type · date · language), topic chips. Body by type:
- **Note:** full verbatim text.
- **Others:** Summary · Entities (icon rows: place + city, book + author, person, product) · *Transcript / extracted text* (collapsible) · **Open original** button · stored file/thumbnail.
- **Needs content:** yellow banner *This reel needs content — paste the text or add screenshots*, with a paste box and **Add images** button on the item itself.

### 3.6 Chats (recall)
- **Chats tab = history only:** title *Chats*, list of all past chats (newest first: first question + date). No "New chat" button — a new chat always starts from the Home ask bar. Tapping a chat reopens it, where follow-up questions can still be asked.
- Chat: user message right-aligned in a `--surface-2` bubble. Mimmo's answer left, full width, no bubble, streamed. Composer pinned at the bottom.
- **Sources** block under every answer:
  - Notes → quote card with full verbatim text, date, accent left bar.
  - Everything else → compact source card (icon/thumbnail, title, type) opening the item; secondary *Open original*.
- No match → *Nothing saved on this.*, then a dimmed section **Closest things you have** captioned *Not a direct match*.
- Answer language = question language.

### 3.7 Sign-in
Centred: wordmark, tagline *Your second brain*, **Continue with Google**. Non-owner account → *This Mimmo is private.*

---

## 4. Global states & feedback
- Skeleton rows while loading; *Processing…* badge on new items.
- Toasts bottom-centre above the tab bar, 3 s, never block input.
- Touch targets ≥ 44×44px with ≥ 8px gaps.
- Visible 2px `--accent` focus ring for keyboard (PC).
- Every input has a visible label or `aria-label`; icon-only buttons have `aria-label`.
- No horizontal page scroll (chip rows scroll inside their own row).

## 5. Pre-delivery checklist
- [ ] Tokens only, no raw hex in components
- [ ] Contrast ≥ 4.5:1 on every text pair (except the accepted white-on-accent buttons)
- [ ] SVG icons only, no emoji icons
- [ ] Touch targets ≥ 44px, safe areas respected
- [ ] Focus ring visible; keyboard reachable
- [ ] `prefers-reduced-motion` respected
- [ ] Checked at 375px, 768px, 1024px, 1440px
