# Mimmo — rules for every Claude session

Mimmo is the owner's personal "second brain": a PWA (iPhone + PC), an iPhone Shortcut, and a
Firebase backend with Gemini. The owner is **not a programmer**: explain in plain language,
keep questions to user-visible choices, look technical facts up yourself.

## Start of every session

1. Read `docs/PROGRESS.md` (what's done, gotchas), then your milestone in
   `docs/IMPLEMENTATION_PLAN.md` (§3 = how a milestone is run).
2. Read only the TDD/PRD sections the milestone lists. Screens: read all of
   `docs/design-system/mimmo/MASTER.md`. MASTER.md wins on anything visual.
3. Don't re-design what `docs/TDD.md` already decides. Deviations go in PROGRESS.md.

## Layout (npm workspaces)

- `shared/src/` — code used by both web and functions (types, `config.ts` = every tunable value).
  Imported as `@mimmo/shared/<file>`; esbuild/Vite inline it. Never list it as a dependency.
- `functions/src/` — Cloud Functions by feature. `index.ts` exports only; its first import
  must stay `./lib/region` (sets europe-west1 before any function is defined).
- `functions/test/` — emulator tests (rules, integration). Unit tests sit next to code.
- `web/src/` — `app/` (router, layout, guards) · `features/<name>/` · `components/` · `lib/` · `styles/`.
- `rules/` — security-rules **templates** with `__OWNER_UID__`. `npm run rules:build` writes
  the deployable `/firestore.rules` and `/storage.rules` (generated, git-ignored).
- `docs/` — PRD, TDD, plan, PROGRESS, design system.

## Conventions

- One component or one job per file; soft cap ~300 lines. Tests next to code (`*.test.ts(x)`).
- Handlers are thin: `requireOwner()` (functions/src/lib/owner.ts) → validate → call a service.
- No colour/size/font values outside `web/src/styles/tokens.css` (a copy of the design-system
  file; `npm run check` fails if they differ or if raw colours appear in `web/src`).
- Icons only from `lucide-react`. No emoji as UI icons. Status = icon + label, never colour only.
- TypeScript strict everywhere. Gemini is always faked in tests; real calls only in the live
  smoke test (≤ ~20 per milestone).

## Commands (run from the repo root, PowerShell)

- Node/Java may be missing from an old shell's PATH. Refresh first:
  `$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`
- `npm run check` — types, lint, format, unit tests, design checks (also the pre-commit hook).
- `npm run test:emulators` — rules/integration tests in the Firebase emulators (needs Java).
- `npm run emulators` + `node scripts/seed-emulator.mjs` + `npm run dev:emulators -w web` —
  local app at http://127.0.0.1:5173 (use 127.0.0.1, not localhost: sign-in breaks otherwise).
  Seeded accounts: "Mimmo Owner" (owner) and "Stranger".
- `npm run deploy` — check, build, `firebase deploy`. Deploy after every milestone.
- npm 11 blocks install scripts: approve new ones with `npm install-scripts approve <pkg>`.

## Owner uid

One place: `OWNER_UID` in `functions/.env` (live) and `functions/.env.local` (emulators).
Functions read it as a param, the rules build and the web build read the same file.

## Closing a milestone (plan §3.2)

Gate green → advisor review → owner's "Try it yourself" → commit (no confirmation needed) →
deploy → append ≤ 15 lines to `docs/PROGRESS.md`.
