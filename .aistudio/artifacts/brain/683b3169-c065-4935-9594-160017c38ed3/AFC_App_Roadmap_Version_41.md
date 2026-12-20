# AFC App Roadmap — Version 41

Master roadmap consolidating all version summaries (Version 2.0, Version 3.0, Version 4.0, and Version 5.0) alongside detailed feature lists in bullet-point format with clear completion statuses and deferred multi-club infrastructure notes.

---

## Version 2.0 Series (v2.6 – v2.9.0) — Foundation, Sideline Operations & Player Profiles

**Version Summary:** Established core club security and team code gating, Google Sheet-backed drill and video libraries, integrated session attendance and present-only scrimmage lineups, longitudinal player evaluations with 360-degree Individual Development Plans (IDPs), single-use invite guardrails, offline JSON backups, and locked-down inline Vimeo playback.

* **[Completed — v2.6] Team Code Gating & Admin Audit:** Baseline Team Code gating during registration, invite links, and Settings admin panel for viewing users and read-only session oversight.
* **[Completed — v2.6] Drill & Video Library Google Sheet Integration:** Master Google Sheet integration for the Drill Library (Technical, Tactical, Fitness categories; standardized subcategories; progressions; coaching points; tags; GitHub raw media URLs) alongside the Video Library.
* **[Completed — v2.6] Integrated Session Attendance & Calendar:** Session check-ins inside the Session Planner/Calendar with historical attendance tracking and absence reasons per player.
* **[Completed — v2.6] Present-Only Scrimmage Lineup Builder:** Filters available scrimmage rosters based on live session check-ins so lineups are built from physically present players.
* **[Completed — v2.6] Full Club Backup Baseline:** Offline export baseline securing club rosters, sessions, and library data.
* **[Completed — v2.7] Longitudinal Player Evaluation Baseline:** Longitudinal player tracking and position skill rubric architecture establishing the baseline Master Roster player modal and data schema.
* **[Completed — v2.8.0] In-Builder Drill/Video Pickers & Session Editing:** Pop-up modals to search, preview, and insert Technical, Tactical, and Fitness drills (with station-labeled titles) and Warm-Up Team Talk Film videos; plus opening, editing, and re-saving existing session plans.
* **[Completed — v2.8.1] Automatic Roster-to-Game Day Sync:** Removed manual sync button; Master Roster additions, edits, and removals auto-populate the Game Day player pool in real time.
* **[Completed — v2.8.2] Temporary Trial Players in Scrimmage Builder:** Added + Add Trial Player with session-isolated TRIAL badge and one-click Promote to Roster shortcut.
* **[Completed — v2.8.3] 360° Player Profiles & IDPs:** Side-specific position tags (LCB/RCB/LCM/RCM/etc.), Smart Auto-Fill, preferred foot, jersey #, fitness status, Season Goals, timestamped coaching feedback log, Strengths/Focus boxes, and 1-page printable handout.
* **[Completed — v2.8.4] Secure Access Control, Sideline UX & Guardrails:** Single-use email-bound invite tokens, admin approval gate, invite revocation, Top-Bar Team Switcher, Calendar Next Up banner, Sticky Mobile Save Bar, Duplicate Session/Copy Lineup, Roster Filter Bar, role guardrails, and JSON Backup/Restore.
* **[Completed — v2.9.0] Vimeo Embed Restriction & Link Lockdown:** Locked down embedded Vimeo player overlays, external redirect links, title/byline badges, and interactive wrappers—restricting interaction strictly to inline playback controls.

---

## Version 3.0 Series (v3.0.0 – v3.2.x & Pre-v4.0) — Offline-First Architecture, Stabilization & Tactical Expansion

**Version Summary:** Completed the offline-first normalized IndexedDB architecture, modular vertical-slice TypeScript refactoring, semantic versioning, Pre-v4.0 full feature audit, drill and activity reordering, custom Ambassadors FC PWA/desktop app-window launch, multi-season archiving and call-ups, tactical matchup board and Set-Piece Lab, DOC curriculum governance and club branding, AI session/IDP synthesis, Roster Attendance Summary, Role Preview and Player View, and v3.2.x dark mode, mobile landscape split-screen scrimmage, pinny customization, categorized quick-tags, and reusable Warm-Up templates. App is stabilized and ready to begin Version 4.0 once external GitHub/Vercel deployment checks resume.

* **[Completed — v3.0.0] Offline-First Local Storage & Normalized IndexedDB Migration:** State migrated from browser localStorage to an embedded IndexedDB relational store with silent v2.x auto-migration, local caching of session plans, drill media, and rosters for 100% airplane-mode access, plus background Outbox Sync Queue and top-bar connection status pill.
* **[Completed — v3.0.0] Rename CLUB OWNER Role Badge to DEVELOPER:** Updated Invite Status role pill badge in Settings / Access Control to display DEVELOPER while preserving dark navy INVITE STATUS header and light-blue pill styling.
* **[Completed — v3.0.0] Editable Team Codes in Team Toggle Window:** Direct editing of team codes (e.g., AFC-1112, AFC-0910, AFC-7222) inside the team toggle/visibility window, saving to local state/IndexedDB and queuing for sync while preserving ON/OFF toggles.
* **[Completed — v3.1.0 / v3.1.6] Creator Drill Views & Bulk Link Importer:** Creator drill views with `<- All Drills` back button, creator-scoped filters, optional `Visit Channel ->` link, and single-link bulk import from public websites, Google Docs/Sheets, and YouTube channels/playlists.
* **[Completed — v3.1.0 / v3.1.13] Expanded Scrimmage Formation Pull-Down Shapes:** Added 4-3-3, 3-5-2, 3-4-3, and 4-1-2-3 formation shapes in the scrimmage formation pull-down menu.
* **[Completed — v3.1.1 | Priority 1] Modular Restructuring & Semantic Version Tracking:** Modularized the codebase into vertical slices (`src/core/`, `src/features/`, `src/shared/`, `src/styles/`) and added semantic `MAJOR.MINOR.PATCH` release tracking (`v3.2.0`) via server `/api/app-version`.
* **[Completed — Pre-v4.0 | High Priority] Audit All Existing Features:** Completed end-to-end codebase, TypeScript, build, and runtime smoke verification across existing features, ensuring modal/toast workflows replace native browser dialogs, dark-mode contrast is legible, and live endpoints operate without regressions.
* **[Completed — Pre-v4.0 | High Priority] Drill Reordering — Arrows & Direct Rank Entry:** Added up/down arrow controls and direct numeric rank entry (`1..N`) in the Drill Library with automatic re-indexing of surrounding drills, immediate persistence, and Google Sheet / cloud `sortOrder` sync.
* **[Completed — Pre-v4.0 | High Priority] Custom App Icons & Styling/Build Stability:** Replaced generated placeholder icons with custom Ambassadors FC crest icons (`Logo-ambassadors.png`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`, and `icon.svg`), updated manifest and HTML links, and stabilized styling and builds.
* **[Completed — v3.2.0 / Pre-v4.0 | High Priority] Server-Connected Desktop / App Window Launch:** Enabled desktop/Start-menu PWA standalone window launch (`window-controls-overlay` + `standalone`, `launch_handler`), service worker precaching, `/api/app-version` live server update notifications with in-app reload prompt, and an in-app desktop install guide modal.
* **[Completed — v3.1.1 | Priority 2] Multi-Season Archiving & Cross-Team Call-Ups:** Separated permanent Player Identities from seasonal Team Rosters with year-end season archiving snapshots, Season Manager rollover workflows, and internal club guest call-ups.
* **[Completed — v3.1.2 | Priority 3] Tactical Matchup Board & Set-Piece Lab:** Upgraded Game Day & Scrimmage Lineup Builder with opposing formation overlays, interactive Set-Piece Lab (attacking/defending corners, free kicks, throw-ins), and fitness-aware substitution rotations.
* **[Completed — v3.1.3 | Priority 4] DOC Curriculum Governance & Club Theming:** Added monthly DOC curriculum focus themes pushed across team calendars, compliance visibility, and configurable club branding (crest, color palettes, and custom printable IDP handout motto).
* **[Completed — v3.1.4 | Priority 5] AI-Assisted Session & IDP Synthesis Engine:** Integrated server-side Gemini synthesis (`/api/synthesize-session`) to assemble tailored sessions from the Master Drill Library based on tactical themes, rubric gaps, and expected attendance, plus automated IDP drill recommendations.
* **[Completed — v3.1.5 | Priority 6] Post-Match & Session Attendance Summary:** Added under the Roster tab as **Attendance Summary**, summarizing session attendance, drill volume, and matchday lineup minutes per player with CSV export and coach carryover notes into IDP check-ins.
* **[Paused — Phase 1 / After 24h Limit | Medium Priority] GitHub & Vercel Deployment Resumption:** Resume pushes and deployments after the 24-hour limit clears, maintaining one clean production deployment and removing duplicate projects.
* **[Completed — v3.1.7–v3.1.10] Multi-Video Drill Variations, Alerts Infrastructure, Player View & Role Preview:** Implemented multiple video variations per drill, read-only Player View with session review tracking and embedded YouTube/Vimeo playback, admin Role Preview switcher (Club Admin, Head Coach, Assistant Coach, Team Manager, Player), and underlying training/game alert logging (Settings alerts/appearance controls hidden in UI per preference).
* **[Completed — v3.2.0 / v3.2.x] UI Theming, Mobile Split-Screen, Team Admin & Drill Controls:**
  * Automatic system light/dark mode with soft dark grays and off-white text (avoiding harsh pure black/white), fixed dark-mode contrast on Next-Up buttons and modals, and clean white printable IDP handouts.
  * Simplified Settings UX (hiding manual Dark/Light and Alerts cards, suppressing noisy non-actionable pop-up toasts, and enabling click-to-edit team details with team deletion inside the modal).
  * Mobile landscape 3-column split-screen scrimmage layout (Team A left, unassigned/neutral column center, Team B right) and customizable pinny color palettes (Navy, White, Yellow, Orange, Blue, Red, Black).
  * Categorized Drill Library quick-tag groups (Technical, Tactical, Fitness & GK), reusable built-in and custom-saved Warm-Up templates in Session Builder, and session activity Move Up/Down arrow buttons alongside drag-and-drop.

---

## Version 4.0 — Player-Side Learning Suite & Evaluations

**Version Summary:** Delivers dedicated player-facing learning workflows, session review tools, and evaluation capabilities following the completed pre-v4.0 feature audits and stabilization milestones.

* **[Planned — v4.0] Player-Side Learning Suite & Evaluations:** Expanded player-facing learning workflows, interactive session review, and self/coach evaluation tools building on the stabilized v3.2.x foundation.

---

## Version 5.0 — Club Video Broadcasts & AI Voice Intelligence

**Version Summary:** Introduces club-wide administrative video broadcasts paired with contextual synopses and hands-free sideline AI voice-note transcription and parsing into structured coaching records.

* **[Planned — v5.0] Admin Video Broadcast & Notifications:** Club director/admin videos with a short synopsis explaining why the video matters, pushed as notifications to coaches and staff to align on tactics and club operations.
* **[Planned — v5.0] AI Voice Note Transcription & Parsing:** Hands-free/sideline audio recording and speech-to-text transcription with AI relevance filtering and structured parsing into player evaluations, session plans, and coaching notes.

---

## Branding Separation & Deferred Multi-Club Infrastructure

**Architecture Summary:** Separates club branding assets from individual profile avatars while deferring full multi-tenant database isolation and containerized hosting until core features stabilize and traffic requires them.

* **[Ongoing Architecture Standard] Club Branding vs. Profile Image Separation:** Organization branding assets (club crests, logos, and headers) remain separate from individual player and staff profile avatars.
* **[Deferred Milestone] Multi-Tenant Database Isolation & Containerized Hosting:** Multi-tenant database isolation (such as `club_id` scoping across tables) and containerized hosting migrations are queued for a later milestone once core features stabilize and peak traffic demands them; managed scaling and Google AI Studio access support active development in the meantime.
