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

## Performance & Zero-Regression Guardrails
- Keep persistence debounced for rapid UI edits and always flush immediately on explicit Save, Backup/Restore, and page unload.
- Only re-render inactive tabs when activated (dirty-tab tracking) and guard cloud snapshot handlers with content signatures to avoid echo loops.
- Preserve all Roadmap V18.1 workflows: Team Code gating, `DEVELOPER` role badge, editable Team Codes, Google Sheet Drill/Video sync, Vimeo embed lockdown, offline IndexedDB/Outbox, Multi-Season Archiving, Set-Piece Lab, DOC Governance, Club Branding, AI Session/IDP Synthesis, and Player Load Summaries.

## UI & Layout Workflow (`.cursor/skills/nudge/SKILL.md`)
- Apply the 16 Shift Nudge principles on every UI or layout change: Typography (<=3 sizes per section, clear roles), Grids (aligned columns & intentional negative space), Color (one meaning per hue, strict contrast hierarchy), Communication (clear action copy, designed empty/loading/error states), Proportion (lead with the primary task, tighter inner than outer spacing), Clarity (obvious single job & primary CTA), Precision (aligned edges, light borders), Order (rank importance & match button weight to consequence), Affordance (1 primary next-step color, clear action tiers & control states), Motion (purposeful, quick, respects reduced motion), Efficiency (content leads over toolbars/filters), Restraint (no decorative left-borders on rounded cards, extra shadows, or stacked overlays), Visuals, Universal patterns, Accessibility (contrast, non-color indicators, >=24px tap targets), and Responsibility (real long/empty/dense data).
- Keep the skill files in `.cursor/skills/nudge/` unchanged and use them for layout reviews before major UI changes.
