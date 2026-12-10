# Mimmo

**AI-powered Personal Knowledge Management System. Save anything, then find it again by simply asking.**

![Mimmo](docs/presentation/01-title.png)

## Why it exists

![Why I built it](docs/presentation/03-why.png)

Useful things end up scattered: thoughts in a notes app, reels and TikToks with recommendations,
PDFs from friends, photos of book covers, articles left in an open tab. Saving each one takes a
second. Finding it again weeks later is the hard part, and there is no way to simply ask _"do I have
any good pastry shops saved?"_

## What it does

![Meet Mimmo](docs/presentation/04-idea.png)

- **Save in one tap.** From the iPhone Share menu, or by drag and drop on the PC. No titles, tags or
  folders to fill in.
- **It understands what you saved.** AI reads the text in photos and PDFs, watches YouTube videos,
  and notes the places, books and people mentioned.
- **Ask in plain language.** A written answer comes first, then the sources, in Italian or English.
- **Answers come only from your own items.** If nothing matches, it says so.

## How it works

![How it works](docs/presentation/05-how-it-works.png)

![Library](docs/presentation/06-library.png)

![Asking](docs/presentation/07-asking.png)

There are two ways in (an Apple Shortcut on the iPhone, and the web app on iPhone and PC), one cloud
backend, and one AI:

1. **Save:** the item goes to a Firebase Cloud Function, which stores it.
2. **Understand:** Gemini reads it once, writes a title, a summary and up to three topics, and the
   item is indexed for search.
3. **Ask:** a question is searched several ways, and Gemini writes the answer using only the best
   matching items, which are shown as sources.

## Tech stack

- **App:** React, TypeScript and Vite, as one installable web app (PWA) for iPhone and PC
- **Backend:** Firebase (Hosting, Authentication, Firestore, Storage, Cloud Functions on Node 22)
- **AI:** Google Gemini (Flash-Lite for understanding and answers, plus embeddings for search)
- **Phone capture:** Apple Shortcuts
- **Quality:** Vitest, ESLint and Prettier, checked before every commit; Firebase Emulators for
  local testing

## How it was built

![How I built it](docs/presentation/11-how-i-built-it.png)

![Toolbox](docs/presentation/15-toolbox.png)

Before any code, four documents were written in order, each after a question-and-answer round:
requirements, design system, technical design and build plan. The app was then built one milestone
at a time with Claude Code. The documents are in [`docs/`](docs/).

## Project status

Mimmo is a personal project for a single owner and is under active development.

| Milestone                          | Status |
| ---------------------------------- | ------ |
| M1 — Foundations & sign-in         | Done   |
| M2 — Save from the web app         | Done   |
| M3 — "Save to Mimmo" Shortcut      | Done   |
| M4 — AI processing: text items     | Done   |
| M5 — AI processing: files          | Done   |
| M6 — Library & item detail         | Done   |
| M7 — Recall: the answer            | Done   |
| M8 — Recall: follow-ups & honesty  | Next   |
| M9 — Weekly topic tidy-up          | Planned |
| M10 — Acceptance & hand-over       | Planned |

## Running it locally

Mimmo is built for one owner, so the live app only lets that account in. You can still run the whole
thing on your own computer with test data, using the Firebase Emulators.

**You need:** Node.js 22, Java (for the emulators) and the Firebase CLI (installed with the project).

```powershell
npm install
npm run emulators
```

Then, in a second terminal:

```powershell
node scripts/seed-emulator.mjs
npm run dev:emulators -w web
```

Open http://127.0.0.1:5173 and sign in as the seeded "Mimmo Owner" account.

`npm run check` runs types, lint, formatting, unit tests and the design checks.

To deploy your own copy you would need your own Firebase project: copy `.firebaserc.example` to
`.firebaserc` and `web/.env.example` to `web/.env.production`, and fill them in.

## License

No license yet: all rights reserved.

## Author

**Domenico Vitolo** · [github.com/domenico-vitolo](https://github.com/domenico-vitolo)
