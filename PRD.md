# Ambassadors FC Training App — Product Requirements (PRD)

**Current Version:** `v4.9.1`  
**Positioning:** Dedicated, offline-capable operational and tactical coaching workspace separating technical session planning, sideline attendance, matchday/scrimmage lineups, film study, and longitudinal player development.

## Shipped Capabilities (`v2.6` – `v4.9.1`)
- **Access & Governance:** Email-bound single-use invite tokens, admin approval gate, invite revocation, `DEVELOPER` role badge, inline editable Team Codes, Admin/Player View switcher (including Admin editing of previewed player profiles), DOC Monthly Curriculum Themes & Compliance Dashboard, and Configurable Club Branding.
- **Offline-First Storage & Sync:** Normalized IndexedDB object stores with background Outbox sync queue, live top-bar sync status badge, cached sideline session assets, and PWA manifest/service worker.
- **Club Hub & Media Libraries:** Master Google Sheet & GitHub media Drill Library, Club & Team Video Libraries with Vimeo player lockdown and landscape auto-rotate fullscreen, position-scoped player video access, Bulk URL/Channel importer, and responsive segmented/dropdown sub-tabs.
- **Session Builder & Scrimmage:** Drag-and-drop structured blocks, Team Talk sync, interactive bullet coaching points, dual side-by-side Scrimmage pitches with pinny colors, Trial Players (`TRIAL`), and Cross-Team Club Call-Ups (`CALL-UP`).
- **360° Player Development & Multi-Season:** Position-mapped longitudinal rubrics (`CB`, `FB`, `CM`, `AM`, `ST`, `GK`), Veo film repository, Season Goals, Feedback Log, Attendance Streaks, 1-page branded printable IDP handouts, and Multi-Season Roster Archiving & Rollover.
- **Game Day Command (`v4.9.1`):**
  - Unified Gameday Lineup, Squad & Availability sidebar, and Sub Rotation tracker.
  - Live match clock, End Half workflow, fullscreen clock view, live player minutes tracking, and Season Playing Time Tracker.
  - Live Match Stat Tagger including Shots on Target, Turnovers by third, Corners, Goal Kicks, **Fouls Committed**, **Fouls Won**, and Goals/Assists with pitch-plotting map.
  - Match Notes with hold-to-record voice capture, **offline audio memo fallback**, and **automatic spoken player name / jersey tagging**.
  - Match Summary modal with stat & fouls breakdown, playing-time splits, **1-page PDF export**, **one-tap sync to 360° player profiles**, and **AI Next Session** handoff.
- **AI Synthesis:** Server-backed Gemini session builder (`POST /api/synthesize-session`) informed by **recent match coaching notes, fouls, turnovers, shots**, active player goals, watched film, squad rubric gaps, and the drill library.
- **Calendar & Staff Scheduling:** Month/Week/Day views, recurring training scheduler, external calendar feed import, and **read-only Staff `.ics` schedule export**.

## Verification & Maintenance
- `node scripts/check-architecture.mjs` — Enforces modular LOC targets and safety guardrails.
- `node scripts/smoke-check.mjs` — Verifies version consistency, critical server routes, required feature exports, and asset cleanliness.
- `npm run lint` / `npm run build` — Strict TypeScript and Vite production build verification.
