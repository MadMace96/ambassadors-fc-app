# Ambassadors FC Training App — Product Requirements (PRD)

**Current Version:** `v3.1.0`  
**Positioning:** Dedicated, offline-capable operational and tactical coaching workspace separating technical session planning, sideline attendance, matchday/scrimmage lineups, and longitudinal player development from parent communication platforms.

## Shipped Architecture (v2.6 – v3.1.0)
- **Access & Governance:** Email-bound single-use invite tokens, admin approval gate, invite revocation, `DEVELOPER` role badge, inline editable Team Codes, Admin/Head Coach view switcher, DOC Monthly Curriculum Themes & Compliance Dashboard, and Configurable Club Branding.
- **Offline-First Storage & Sync (v3.0.0):** Normalized IndexedDB object stores with silent v2.x migration, background Outbox sync queue, live top-bar sync status badge, and cached sideline session assets.
- **Curriculum Libraries:** Master Google Sheet & GitHub media Drill Library, Video Library with Vimeo player lockdown, Creator pages, Bulk URL/Channel importer, and in-builder Drill/Video picker modals.
- **Session Builder & Scrimmage:** Drag-and-drop structured blocks, mandatory Team Talk sync, interactive bullet coaching points, dual side-by-side Scrimmage pitches, present-only filtering, Trial Players (`TRIAL`), and Cross-Team Club Call-Ups (`CALL-UP`).
- **360° Player Development & Multi-Season:** Position-mapped longitudinal rubrics (`CB`, `FB`, `CM`, `AM`, `ST`, `GK`), Veo film repository, Season Goals, Feedback Log, Multi-Year history tab, 1-page branded printable IDP handouts, and Multi-Season Roster Archiving & Rollover.
- **Game Day Tactical Board & Load Analytics:** Half-by-half drag-and-drop pitch, Opponent Formation Overlay, Set-Piece Lab (`att_corner`, `def_corner`, `free_kick`, `throw_in`), fitness-aware rotation planner, live match clock, substitution log, and Player Load & Minutes Summary with CSV export.
- **AI Synthesis (`v3.1.0`):** Server-backed Gemini session builder & player IDP drill recommendations (`POST /api/synthesize-session`).

## Upcoming Roadmap (V18.1)
- **Priority 4.5 (`v3.0.4`):** Associated Technique Demo Videos attached directly to drills and diagrams for offline sideline playback.
- **v3.2+ Backlog:** Standalone Drill Animation Studio bridge, attendance streak milestones, and read-only `.ics` staff feed.
