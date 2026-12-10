# "Save to Mimmo" — the iPhone Shortcut

One tap from the Share Sheet saves a link, a PDF, one or several photos, or some text to Mimmo
(TDD §11). Apple doesn't let Claude create a Shortcut file, so you build it once on the iPhone,
following the steps below. It takes about 20 minutes. Claude walks you through it live.

**Words used below**

- *Action* = one block in the Shortcut. Add it with the search bar at the bottom ("Search for
  apps and actions"), type the name in **bold**, tap it.
- *Variable* = a named box that holds a value. Tap a blue field inside an action to pick one.
- *Magic variable* = the result of an earlier action (it shows that action's icon).

---

## 0. Before you start (on the PC)

1. Mimmo's address for the Shortcut is `https://<project-id>.web.app/api/ingest`
   (the project id is in `.firebaserc`, which stays on the PC).
2. The key is the secret `INGEST_KEY`. Show it in PowerShell (from the Mimmo folder):
   `firebase functions:secrets:access INGEST_KEY`
3. Get it to the phone without sending it to anyone: type it, or copy it on the PC and paste it on
   the iPhone with Universal Clipboard (same Apple Account, Bluetooth on). Never put it in a
   chat, email or note that syncs to someone else. This key is the only secret on the phone.

## 1. Create the Shortcut and its settings

1. Shortcuts app → **+** → name it **Save to Mimmo** (tap the name at the top).
2. Tap the **ⓘ** (details) button → turn on **Show in Share Sheet**.
3. Back in the editor, the top block says *Receive … from Share Sheet*. Tap the input types and
   keep only **URLs, Images, PDFs, Text**.
4. In the same block, *If there's no input*: choose **Stop and Respond**, and type
   `Nothing to save`.

## 2. Key and address

| # | Action | Set it to |
|---|---|---|
| 1 | **Text** | paste the key |
| 2 | **Set Variable** | name `key`, input: the Text above |
| 3 | **Text** | `https://<project-id>.web.app/api/ingest` |
| 4 | **Set Variable** | name `endpoint` |

## 3. Connection check (FR-5)

Shortcuts can't catch a failed request, so we check the connection first.

| # | Action | Set it to |
|---|---|---|
| 5 | **Get Network Details** | **Wi-Fi** · **Network Name** |
| 6 | **Set Variable** | `wifi` |
| 7 | **Get Network Details** | **Cellular** · **Number of Signal Bars** |
| 8 | **Set Variable** | `bars` |
| 9 | **If** | `wifi` **does not have any value** |
| 10 | &nbsp;&nbsp;**If** | `bars` **is** `0` (if iOS offers "does not have any value" instead, use that) |
| 11 | &nbsp;&nbsp;&nbsp;&nbsp;**Show Alert** | `Couldn't save — check your connection and try again` (turn off *Show Cancel Button*) |
| 12 | &nbsp;&nbsp;&nbsp;&nbsp;**Stop This Shortcut** | |
| — | &nbsp;&nbsp;End If · End If | (Shortcuts adds these) |

> Check live: turn on Airplane mode and run it. If iOS shows its own error instead of our alert,
> tell Claude: the order of steps 9–10 may need to change for your iOS version.

## 4. Decide what was shared

We test in this order: **link → PDF → photos → text** (TDD §11). The link test comes first
because asking a link for its "file details" can make iOS download the whole page.

| # | Action | Set it to |
|---|---|---|
| 13 | **Text** | *(leave empty)* |
| 14 | **Set Variable** | `message` |
| 15 | **Text** | **Shortcut Input** |
| 16 | **Set Variable** | `shared` |
| 17 | **Match Text** | pattern `^\s*https?://\S+\s*$` in `shared` (turn **Case Sensitive** off) |
| 18 | **If** | *Matches* **has any value** |

### 4a. A link (inside the If from step 18)

Only Instagram and TikTok links send the clipboard (where you copied Meta AI's description),
never other links (FR-1a).

| # | Action | Set it to |
|---|---|---|
| 19 | **Text** | *(leave empty)* |
| 20 | **Set Variable** | `clip` |
| 21 | **Match Text** | pattern `(instagram\|tiktok)\.com` in `shared` (Case Sensitive off). On the phone the `\|` is a plain vertical bar. |
| 22 | **If** | *Matches* **has any value** |
| 23 | &nbsp;&nbsp;**Get Clipboard** | |
| 24 | &nbsp;&nbsp;**Text** | *Clipboard* (so only text is ever sent, never a copied picture) |
| 25 | &nbsp;&nbsp;**Set Variable** | `clip` |
| — | &nbsp;&nbsp;End If | |
| 26 | **Get Contents of URL** | URL: `endpoint` · tap **Show More**: Method **POST** · Headers: add `X-Mimmo-Key` = `key` · Request Body **Form** · fields (type **Text**): `url` = `shared`, `text` = `clip` |
| 27 | **Get Dictionary Value** | Get **Value** for `message` in *Contents of URL* |
| 28 | **Set Variable** | `message` |

**Otherwise** (tap *If* → it already has an *Otherwise* part):

| # | Action | Set it to |
|---|---|---|
| 29 | **Get Details of Files** | **File Extension** of **Shortcut Input** |
| 30 | **If** | *File Extension* **is** `pdf` |

### 4b. PDF (inside the If from step 30)

| # | Action | Set it to |
|---|---|---|
| 31 | **Get Contents of URL** | as step 26, but one field of type **File**: `file` = **Shortcut Input** |
| 32 | **Get Dictionary Value** | `message` in *Contents of URL* |
| 33 | **Set Variable** | `message` |

**Otherwise** (not a PDF):

| # | Action | Set it to |
|---|---|---|
| 34 | **Get Images from Input** | **Shortcut Input** |
| 35 | **Count** | **Items** in *Images* |
| 36 | **If** | *Count* **is greater than** `0` |

### 4c. Photos (inside the If from step 36)

Each photo goes in its own request (Cloud Functions take at most 32 MB per request, TDD §6.6).
The first reply gives an `itemId`; the next photos carry it, so they all become **one** item.

| # | Action | Set it to |
|---|---|---|
| 37 | **If** | *Count* **is greater than** `10` |
| 38 | &nbsp;&nbsp;**Show Alert** | `Share at most 10 photos at a time` |
| 39 | &nbsp;&nbsp;**Stop This Shortcut** | |
| — | &nbsp;&nbsp;End If | |
| 40 | **Text** | *(leave empty)* |
| 41 | **Set Variable** | `itemId` |
| 42 | **Repeat with Each** | item in *Images* |
| 43 | &nbsp;&nbsp;**Convert Image** | *Repeat Item* to **JPEG** |
| 44 | &nbsp;&nbsp;**Resize Image** | *Converted Image* · **Longest Edge** · `2048` |
| 45 | &nbsp;&nbsp;**Calculate** | *Repeat Index* **−** `1` |
| 46 | &nbsp;&nbsp;**Get Contents of URL** | as step 26, fields: `file` (File) = *Resized Image* · `partIndex` (Text) = *Calculation Result* · `totalParts` (Text) = *Count* · `itemId` (Text) = `itemId` |
| 47 | &nbsp;&nbsp;**Get Dictionary Value** | `message` in *Contents of URL* |
| 48 | &nbsp;&nbsp;**Set Variable** | `message` |
| 49 | &nbsp;&nbsp;**Get Dictionary Value** | `itemId` in *Contents of URL* |
| 50 | &nbsp;&nbsp;**Set Variable** | `itemId` |
| 51 | &nbsp;&nbsp;**If** | `itemId` **does not have any value** (Mimmo answered with an error) |
| 52 | &nbsp;&nbsp;&nbsp;&nbsp;**Show Notification** | `message` (if it's empty, show `Couldn't save — check your connection and try again`) |
| 53 | &nbsp;&nbsp;&nbsp;&nbsp;**Stop This Shortcut** | |
| — | &nbsp;&nbsp;End If | |
| — | End Repeat | |

**Otherwise** (plain text, for example from Notes):

| # | Action | Set it to |
|---|---|---|
| 54 | **Get Contents of URL** | as step 26, one field (Text): `text` = `shared` |
| 55 | **Get Dictionary Value** | `message` in *Contents of URL* |
| 56 | **Set Variable** | `message` |
| — | End If · End If · End If | |


## 5. Tell you what happened

| # | Action | Set it to |
|---|---|---|
| 57 | **If** | `message` **has any value** |
| 58 | &nbsp;&nbsp;**Show Notification** | `message` ("Saved to Mimmo", "Already saved on 3 Dec", or a plain error) |
| 59 | **Otherwise** · **Show Alert** | `Couldn't save — check your connection and try again` |
| — | End If | |

## 6. Share the Shortcut link with yourself (backup)

Shortcut → **Share** → **Copy iCloud Link**, and keep the link somewhere private (it contains the
key, so treat it like a password). It is deliberately **not** saved in this repository.

---

## What Mimmo expects (for reference)

`POST /api/ingest`, header `X-Mimmo-Key`, a Form body (`multipart/form-data`, or urlencoded when
there is no file: iOS picks) with any of:
`url` · `text` · `file` (one or more) · `itemId` · `partIndex` · `totalParts`.
Reply: JSON `{status: "saved"|"duplicate"|"error", itemId?, message, savedAt?}`; the Shortcut shows
`message` as-is. Wrong or missing key → 401. File over 25 MB → 413. Other file types → 415.

- An Instagram/TikTok link with an empty clipboard, the same link, or only another link on the
  clipboard is saved as **Needs content** (add the description later from the item page, M6).
- **Changing the key:** `firebase functions:secrets:set INGEST_KEY` → `npm run deploy` → edit
  action 1 in the Shortcut.

## Troubleshooting

- **Instagram/TikTok shared a caption plus the link as text:** it goes to the text branch and is
  saved with the caption as its text (not "Needs content"). Mimmo still recognises the link.
- **Articles from the Google app** share a `share.google` forwarding link that Mimmo can't follow.
  Share articles from Safari or Chrome instead.
- **A big PDF on a slow connection shows an iOS error:** requests through the web address stop
  after 60 seconds. Try again on Wi-Fi.
- **Every save says "Mimmo didn't accept this Shortcut":** the key in action 1 doesn't match.
  Copy it again from step 0.
