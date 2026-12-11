# Ambassadors FC Training App — Agent & Architecture Invariants

## Runtime & Build
- Full-stack app served via `server.ts` (Express + Vite middlewares in dev, `dist/` static + API routes in production).
- Never expose secrets or API keys in client code; Gemini synthesis runs strictly through `POST /api/synthesize-session`.
- Never use `window.alert`, `window.confirm`, or `window.open`; always use the in-app modal/toast helpers.

## Directory Boundaries
- `src/styles/` — Modular CSS layers (`base.css`, `session-builder.css`, `media-vimeo.css`, `scrimmage.css`, `calendar-pitch.css`, `modals-eval.css`, `workspace-governance.css`, aggregated in `app.css`).
- `src/shared/` — Typed domain interfaces (`contracts.ts`), static lookup matrices (`constants.ts`), and pure stateless helpers (`utils/`).
- `src/core/` — Performance utilities (`perf.ts`), IndexedDB/outbox persistence, and cloud sync orchestration.
- `src/features/` — Vertical feature domains (`auth`, `calendar`, `session-builder`, `drills`, `videos`, `roster`, `gameday`, `governance`), each organized into small files targeting 150–300 LOC with a barrel `index.ts`.

## Performance, Boot Speed & Anti-Bloat Guardrails
- Keep initial boot non-blocking: load Firebase compat SDK asynchronously in the background (`src/core/firebaseClient.ts`) and lazy-load large secondary data/modals (e.g., `roleOnboardingData.ts`) on demand.
- Keep persistence debounced for rapid UI edits and always flush immediately on explicit Save, Backup/Restore, and page unload.
- Only re-render inactive tabs when activated (dirty-tab tracking) and guard cloud snapshot handlers with content signatures to avoid echo loops.
- Enforce modular file size limits automatically with `npm run check:arch` (and `npm run verify`); decompose files exceeding 500 LOC rather than expanding legacy ceilings.
- Preserve all Roadmap V18.1 / V21 workflows: Team Code gating, `DEVELOPER` role badge, editable Team Codes, Google Sheet Drill/Video sync, Vimeo embed lockdown + 70% anti-skip watch check, offline IndexedDB/Outbox, Multi-Season Archiving, Set-Piece Lab, DOC Governance, Club Branding, AI Session/IDP Synthesis, Preview Login Bypass, and Player Load Summaries.
