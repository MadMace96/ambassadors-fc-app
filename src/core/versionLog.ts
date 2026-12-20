export interface VersionHistoryEntry {
  version: string;
  date: string;
  note: string;
}

export interface AppFeatureCategory {
  category: string;
  badge: string;
  features: string[];
}

export const APP_FEATURE_ROADMAP_CATEGORIES: AppFeatureCategory[] = [
  {
    category: 'Calendar & Club Scheduling',
    badge: 'Calendar',
    features: [
      'Month & weekly schedule grid synced across selected visible teams',
      'Custom per-team colors with shaded event pills by activity type',
      'Today / Next-Up sideline banner with 1-tap attendance & open shortcuts',
      'Batch recurring session creator & ICS/HTML league schedule parser'
    ]
  },
  {
    category: 'Session Builder & Practice Planner',
    badge: 'Builder',
    features: [
      'Structured 5-part session builder with duration & coaching points',
      'Instant In-Builder Drill Picker drawer with post-game priority matches',
      'Scrimmage pinny & lineup organizer + temporary trial player slots',
      'Enlarged Tactical Field modal & AI-assisted session plan synthesis'
    ]
  },
  {
    category: 'Game Day & Match Command',
    badge: 'Game Day',
    features: [
      'Interactive 1st & 2nd half pitch lineup with 1-tap Copy Last Game',
      'Live match clock, substitution log & Train Only matchday toggle',
      'Live Match Stat Tagging & Sample-Size rollup synced to Player 360°',
      'Interactive Set-Piece Lab, opponent formation overlay & post-game priorities'
    ]
  },
  {
    category: 'Master Roster & 360° IDPs',
    badge: 'Roster',
    features: [
      'Team-isolated rosters with live Game Day sync & Attendance Summary',
      'Longitudinal 3-window 1–9 Position Rubric Matrix (Below / Std / Exceeding)',
      'Player-scoped Veo Film Repository & 360° Coaching/Reflection Feedback Log',
      'Multi-year season IDP history & white 1-page printable handouts'
    ]
  },
  {
    category: 'Drill & Video Libraries',
    badge: 'Libraries',
    features: [
      'Live Google Sheet drill sync with diagrams & batch tagging memory',
      'Admin drill editor, removable warm-up presets & custom display order',
      'Private in-app Vimeo & YouTube film player with scrubbed timeline controls',
      'Player Learning Suite & full-video watch engagement tracking'
    ]
  },
  {
    category: 'DOC Governance, Branding & AI',
    badge: 'Governance',
    features: [
      'DOC monthly curriculum themes & club-wide compliance progress bars',
      'Custom club name, colors, print motto & device crest image upload',
      'Multi-season archival rollovers, permanent registry & guest call-ups',
      'Full club JSON backup export & pre-restore contents verification'
    ]
  },
  {
    category: 'Access Control, Offline Sync & Shell',
    badge: 'Security & Sync',
    features: [
      'Editable team details/colors, shareable onboarding links & single-use invites',
      'Signed-in user avatar & profile editor + strict Player Learning Suite lockout',
      'Offline-first IndexedDB v3.0 stores & background Firestore outbox queue',
      'Settings Light/System/Discord dark-gray theme toggle & PWA v4.0 shell'
    ]
  }
];

const DEFAULT_VERSION_HISTORY: VersionHistoryEntry[] = [
  {
    version: '4.9.8',
    date: '2026-12-19',
    note: 'v4.9.8 Release — Global Top-Bar Team Switcher, Roster Stats & Summary & Siri-Style Voice Popout: Moved the team selector dropdown into the top bar above the contextual action bar; renamed Roster Summary to Stats & Summary with Overall & League Game Records (W-D-L, Points, GF, GA, GD, Clean Sheets); wired the 3-pane Roster/Stats & Summary/Attendance view with synced date ranges; and embedded the Hold Voice recorder inside Live Player & Team Notes with a swipe-up bottom popout tray on Lineup, Stats, and full-screen Game Day.'
  },
  {
    version: '4.8.8',
    date: '2026-12-17',
    note: 'v4.8.8 Release — Synced from GitHub main: Added web push notification alerts and service worker support, cloud session sync merge/conflict safeguards, live session presence & recovery modals, coach assignments per session block, Team Manager session/profile access updates, calendar top agenda card, Club Hub film sub-tabs, live match stats persistence, and mobile/scrimmage full-screen layout polish.'
  },
  {
    version: '4.7.1',
    date: '2026-12-10',
    note: 'v4.7.1 Release — Session Tab Ordering, Variation Combining, Instagram/Facebook Film Support & Mobile Polish: Added movable/hideable Session Builder phase tabs with the "+" Activity Block picker and variation drag-to-combine in the Drill Library; expanded Drill & Video URL auto-fill for Instagram Reels and Facebook Videos; added Google Drive GIF selector & magic-byte media proxy support; synced Player Grade profiles between Settings and Roster; reserved drill comments strictly for scheduled Session Plans; and preserved left-to-right Roster layout, clean nav headers, silent local/Drive drill auto-sync, and Head Coach drill creation.'
  },
  {
    version: '4.5.0',
    date: '2026-12-09',
    note: 'v4.5.0 Release — Roster Left-to-Right Layout, Dark-Mode Contrast & Live Onboarding Links: Updated Master Roster columns strictly left-to-right (Name, Position, School, Grade, Date of Birth) without vertical stacking; fixed dark-mode contrast on the Roster, Session Attendance cards, and 360° Player Profile header & tabs; normalized Train Only tag handling; synced GitHub repo metadata; and fixed Email Invite & Registration links to always use the live active app domain with cloud pre-fetch before registration checks.'
  },
  {
    version: '4.1.0',
    date: '2026-12-07',
    note: 'v4.1 Roadmap Expansion — Rubric N/A, Gated Matchday Tracking, Train Only & Live Stat Tagging: Added N/A (Not Observed) rubric rating excluded from averages across scoring, comparisons, and printable handouts; introduced Dual Evaluation Stream tracking (Training vs Matchday) with Gated Draft score privacy until 1-on-1 review; added Train Only player designation with per-match Game Day override; built Live Match Stat Tagging with sample-size vs quality weighting and one-tap Player 360° + Veo clip sync; grouped Settings Access Control by Team Code with Active vs Pending subsections; added Warm-Up quick Clear button; standardized First Name + Last Initial display; and hardened Large Tactical Field landscape/full-screen sizing.'
  },
  {
    version: '4.0.0',
    date: '2026-12-06',
    note: 'v4.0 Release — Player Learning Suite, 1–9 Rubric Matrix & Profile Polish: Upgraded Player Evaluations to a 1–9 numeric scale (1–3 Below Standard, 4–6 Standard, 7–9 Exceeding Standard) with numeric averages, progression deltas, and gap drill matching; added removable Warm-Up Preset templates with Restore Built-Ins; standardized pitch player tokens to First Name + Last Initial; added True Full-Bleed toggle inside the Enlarged Tactical Field; exposed personal avatar/DOB/bio (plus School for Player profiles) editing & Light/Dark Theme toggle in Settings; added Quick App Access & Shareable Onboarding Links with role pre-assignment; and launched the v4.0 Player Learning Suite (strict Session Builder lockout, read-only session viewer with video & diagrams, interactive Player Self-Reflections synced to 360° logs, and My 1–9 Progress viewer).'
  },
  {
    version: '3.2.0',
    date: '2026-12-04',
    note: 'Tactical Field Modal, Role Switcher, Watch Tracking & Soft Dark Mode (v3.2.0): Added Player read-only access with Tactical/Technical YouTube film viewing; added the Admin 5-Role View Switcher (Club Admin, Head Coach, Assistant Coach, Team Manager, Player) with a persistent preview banner; tracked Player session review & full-video watch tallies; filtered hidden teams out of workspace dropdowns; unlocked read-only Scrimmage Lineup Rearrangement without altering training plans; added the Enlarged Scrimmage & Game Day Tactical Field Modal with right-hand roster; bumped app shell caching to v3.2.0; and introduced System Auto, Light, and soft-gray Dark Modes.'
  },
  {
    version: '3.1.0',
    date: '2026-12-01',
    note: 'Club Suite Expansion (v3.1.0): Added Multi-Season Roster Archival & Rollovers, Multi-Year Player IDP History, Cross-Team Club Guest Call-Ups, Tactical Opponent Formation Overlay, Interactive Set-Piece Lab, Fitness-Aware Rotation Planner, DOC Monthly Curriculum Themes & Compliance Dashboard, Configurable Club Branding, AI-Assisted Session & IDP Synthesis Engine, and Post-Match & Session Load Summaries.'
  },
  {
    version: '3.0.0',
    date: '2026-11-26',
    note: 'Offline-First IndexedDB v3.0.0, Background Outbox Sync, Inline Team Code Editing, DEVELOPER Role Pill & Smart League Schedule Import: Migrated local state to normalized IndexedDB tables (clubs, seasons, teams, players, team_rosters, player_evaluations, sessions, attendance, lineups, drill_library, sync_queue) with silent v2.x backup migration and offline sideline media caching; added live top-bar Sync Status indicator with offline outbox flushing; renamed Club Owner invite status pill to DEVELOPER; enabled inline Team Code editing in Settings; and upgraded Calendar Sync with a server-side feed proxy plus smart multi-line/HTML paste parsing for login-walled portals like National 1 League.'
  },
  {
    version: '2.9.2',
    date: '2026-11-25',
    note: 'Roster Review Badges, Game Day Drill Recommendations & Access Removal Fix: Added clickable Review Readiness badges (0/3–3/3) and "Needs Review" filter on the Master Roster while moving attendance status strictly to Session Builder & Game Day; added Post-Game Notes & Training Priorities in Game Day that surface matching Recommended Drills at the top of the Session Builder Drill Picker; and permanently deleted removed coaches/invites from Firestore using FieldValue.delete() and removal tombstones.'
  },
  {
    version: '2.9.1',
    date: '2026-11-24',
    note: '360° Longitudinal Player Review & Veo Film Repository: Added 3 seasonal evaluation windows (Session 1 Late Nov, Session 2 Late Jan, Session 3 Mid-Mar), auto-mapped Position Rubric Matrix (CB/FB/CM/AM/ST/GK) with Technical Prerequisite + Defending/Attacking grading, Side-by-Side Longitudinal Progression Table, player-scoped Veo Film Repository (Technical/Tactical + Baseline/Benchmark), and updated 1-page Printable Feedback Handout.'
  },
  {
    version: '2.9.0',
    date: '2026-11-24',
    note: 'Vimeo Embed Restriction & Link Lockdown: Stripped Vimeo title/byline/portrait/share overlays, added protective click-shielding with a sleek YouTube/Vimeo-style overlaid control bar (full-width scrub timeline, icon-only Play/Pause & -10s Rewind, pop-up vertical volume control, In-App Fullscreen, and auto-hide during playback), and locked Warm-Up Vimeo reference links to private in-app playback.'
  },
  {
    version: '2.8.4',
    date: '2026-11-24',
    note: 'Secure Access Control, Invite Verification & Full Club Backup: Added unique email-bound single-use invite tokens with token revocation & pending invite removal, pre-send invite email confirmation prompt, configurable Club Admin approval gate with Approve/Deny queue, and one-click Full Club JSON Backup Export & Restore in Settings.'
  },
  {
    version: '2.8.3',
    date: '2026-11-24',
    note: 'Rich 360° Player Profiles & IDPs: Added direct Roster tab Jersey # & profile editing, side-specific position tags (LCB/RCB/LB/RB/LCM/RCM/LS/RS) with Smart Auto-Fill channel matching, Preferred Foot, Fitness Status, Season Goals, Superpowers/Focus boxes, timestamped Coaching Feedback Log, and 1-page Printable Player Handout.'
  },
  {
    version: '2.8.2',
    date: '2026-11-24',
    note: 'Temporary Trial Players in Scrimmage Lineup Builder: Added dedicated "+ Add Trial Player" pop-up (Name, Position(s), Preferred Foot), distinct TRIAL badges on both bench chips and scrimmage pitch tokens, strict single-session isolation, and one-click "+ Roster" promotion.'
  },
  {
    version: '2.8.1',
    date: '2026-11-24',
    note: 'Automatic Roster-to-Game Day Synchronization: Removed the manual "Sync to Game Day Squad" button; additions, edits, position changes, bulk imports, and removals on the Master Roster now automatically sync to the Game Day squad and pitch/bench in real time while preserving matchday availability.'
  },
  {
    version: '2.8.0-ux2',
    date: '2026-11-23',
    note: 'Sideline UX Slice 2: Added Sticky Bottom Mobile Save Bar with live Unsaved Changes indicator, one-tap Duplicate Session (on Calendar & Builder), one-tap Copy Last Game\'s Lineup in Game Day, and Quick Search & Present/Absent Filter Bar on the Master Roster.'
  },
  {
    version: '2.8.0-ux1',
    date: '2026-11-23',
    note: 'Sideline UX Slice 1: Added Global Top-Bar Team Switcher pill, "Today / Next Up" Sideline Banner on the Calendar with one-tap Open & Attendance shortcuts, and Instant In-Builder Drill Picker Drawer (+ Add From Drill Library).'
  },
  {
    version: '2.7.14',
    date: '2026-11-23',
    note: 'Completed v2.7 close-out polish: added Batch Tagging Memory ("Recently Used Tags") in Admin Drill Editor, hid empty Open slots in Clean Preview & Print, protected Master Roster deletion (× and bulk replace) for Head Coaches & Club Admins, added temporary Scrimmage Guest / Coach player input, iPad/touch bench-to-field placement, one-tap mobile activity buttons, and matching ✓/✕ Game Day attendance.'
  }
];

const UPGRADE_CHANGELOG_ENTRIES: VersionHistoryEntry[] = [
  {
    version: '2.8.1',
    date: '2026-11-24',
    note: 'Automatic Roster-to-Game Day Synchronization: Removed the manual "Sync to Game Day Squad" button; additions, edits, position changes, bulk imports, and removals on the Master Roster now automatically sync to the Game Day squad and pitch/bench in real time while preserving matchday availability.'
  },
  {
    version: '2.8.2',
    date: '2026-11-24',
    note: 'Temporary Trial Players in Scrimmage Lineup Builder: Added dedicated "+ Add Trial Player" pop-up (Name, Position(s), Preferred Foot), distinct TRIAL badges on both bench chips and scrimmage pitch tokens, strict single-session isolation, and one-click "+ Roster" promotion.'
  },
  {
    version: '2.8.3',
    date: '2026-11-24',
    note: 'Rich 360° Player Profiles & IDPs: Added direct Roster tab Jersey # & profile editing, side-specific position tags (LCB/RCB/LB/RB/LCM/RCM/LS/RS) with Smart Auto-Fill channel matching, Preferred Foot, Fitness Status, Season Goals, Superpowers/Focus boxes, timestamped Coaching Feedback Log, and 1-page Printable Player Handout.'
  },
  {
    version: '2.8.4',
    date: '2026-11-24',
    note: 'Secure Access Control, Invite Verification & Full Club Backup: Added unique email-bound single-use invite tokens with token revocation & pending invite removal, pre-send invite email confirmation prompt, configurable Club Admin approval gate with Approve/Deny queue, and one-click Full Club JSON Backup Export & Restore in Settings.'
  },
  {
    version: '2.9.0',
    date: '2026-11-24',
    note: 'Vimeo Embed Restriction & Link Lockdown: Stripped Vimeo title/byline/portrait/share overlays, added protective click-shielding with a sleek YouTube/Vimeo-style overlaid control bar (full-width scrub timeline, icon-only Play/Pause & -10s Rewind, pop-up vertical volume control, In-App Fullscreen, and auto-hide during playback), and locked Warm-Up Vimeo reference links to private in-app playback.'
  },
  {
    version: '2.9.1',
    date: '2026-11-24',
    note: '360° Longitudinal Player Review & Veo Film Repository: Added 3 seasonal evaluation windows (Session 1 Late Nov, Session 2 Late Jan, Session 3 Mid-Mar), auto-mapped Position Rubric Matrix (CB/FB/CM/AM/ST/GK) with Technical Prerequisite + Defending/Attacking grading, Side-by-Side Longitudinal Progression Table, player-scoped Veo Film Repository (Technical/Tactical + Baseline/Benchmark), and updated 1-page Printable Feedback Handout.'
  },
  {
    version: '2.9.2',
    date: '2026-11-25',
    note: 'Roster Review Badges, Game Day Drill Recommendations & Access Removal Fix: Added clickable Review Readiness badges (0/3–3/3) and "Needs Review" filter on the Master Roster while moving attendance status strictly to Session Builder & Game Day; added Post-Game Notes & Training Priorities in Game Day that surface matching Recommended Drills at the top of the Session Builder Drill Picker; and permanently deleted removed coaches/invites from Firestore using FieldValue.delete() and removal tombstones.'
  },
  {
    version: '3.0.0',
    date: '2026-11-26',
    note: 'Offline-First IndexedDB v3.0.0, Background Outbox Sync, Inline Team Code Editing, DEVELOPER Role Pill & Smart League Schedule Import: Migrated local state to normalized IndexedDB tables with silent v2.x backup migration and offline sideline media caching; added live top-bar Sync Status indicator with offline outbox flushing; renamed Club Owner invite status pill to DEVELOPER; enabled inline Team Code editing in Settings; and upgraded Calendar Sync with a server-side feed proxy plus smart multi-line/HTML paste parsing for login-walled portals like National 1 League.'
  },
  {
    version: '3.1.0',
    date: '2026-12-01',
    note: 'Club Suite Expansion (v3.1.0): Added Multi-Season Roster Archival & Rollovers, Multi-Year Player IDP History, Cross-Team Club Guest Call-Ups, Tactical Opponent Formation Overlay, Interactive Set-Piece Lab, Fitness-Aware Rotation Planner, DOC Monthly Curriculum Themes & Compliance Dashboard, Configurable Club Branding, AI-Assisted Session & IDP Synthesis Engine, and Post-Match & Session Load Summaries.'
  },
  {
    version: '3.2.0',
    date: '2026-12-04',
    note: 'Tactical Field Modal, Role Switcher, Watch Tracking & Soft Dark Mode (v3.2.0): Added Player read-only access with Tactical/Technical YouTube film viewing; added the Admin 5-Role View Switcher (Club Admin, Head Coach, Assistant Coach, Team Manager, Player) with a persistent preview banner; tracked Player session review & full-video watch tallies; filtered hidden teams out of workspace dropdowns; unlocked read-only Scrimmage Lineup Rearrangement without altering training plans; added the Enlarged Scrimmage & Game Day Tactical Field Modal with right-hand roster; bumped app shell caching to v3.2.0; and introduced System Auto, Light, and soft-gray Dark Modes.'
  },
  {
    version: '4.0.0',
    date: '2026-12-06',
    note: 'v4.0 Release — Player Learning Suite, 1–9 Rubric Matrix & Profile Polish: Upgraded Player Evaluations to a 1–9 numeric scale (1–3 Below Standard, 4–6 Standard, 7–9 Exceeding Standard) with numeric averages, progression deltas, and gap drill matching; added removable Warm-Up Preset templates with Restore Built-Ins; standardized pitch player tokens to First Name + Last Initial; added True Full-Bleed toggle inside the Enlarged Tactical Field; exposed personal avatar/DOB/bio (plus School for Player profiles) editing & Light/Dark Theme toggle in Settings; added Quick App Access & Shareable Onboarding Links with role pre-assignment; and launched the v4.0 Player Learning Suite (strict Session Builder lockout, read-only session viewer with video & diagrams, interactive Player Self-Reflections synced to 360° logs, and My 1–9 Progress viewer).'
  },
  {
    version: '4.1.0',
    date: '2026-12-07',
    note: 'v4.1 Roadmap Expansion — Rubric N/A, Gated Matchday Tracking, Train Only & Live Stat Tagging: Added N/A (Not Observed) rubric rating excluded from averages across scoring, comparisons, and printable handouts; introduced Dual Evaluation Stream tracking (Training vs Matchday) with Gated Draft score privacy until 1-on-1 review; added Train Only player designation with per-match Game Day override; built Live Match Stat Tagging with sample-size vs quality weighting and one-tap Player 360° + Veo clip sync; grouped Settings Access Control by Team Code with Active vs Pending subsections; added Warm-Up quick Clear button; standardized First Name + Last Initial display; and hardened Large Tactical Field landscape/full-screen sizing.'
  },
  {
    version: '4.5.0',
    date: '2026-12-09',
    note: 'v4.5.0 Release — Roster Left-to-Right Layout, Dark-Mode Contrast & Live Onboarding Links: Updated Master Roster columns strictly left-to-right (Name, Position, School, Grade, Date of Birth) without vertical stacking; fixed dark-mode contrast on the Roster, Session Attendance cards, and 360° Player Profile header & tabs; normalized Train Only tag handling; synced GitHub repo metadata; and fixed Email Invite & Registration links to always use the live active app domain with cloud pre-fetch before registration checks.'
  },
  {
    version: '4.7.1',
    date: '2026-12-10',
    note: 'v4.7.1 Release — Session Tab Ordering, Variation Combining, Instagram/Facebook Film Support & Mobile Polish: Added movable/hideable Session Builder phase tabs with the "+" Activity Block picker and variation drag-to-combine in the Drill Library; expanded Drill & Video URL auto-fill for Instagram Reels and Facebook Videos; added Google Drive GIF selector & magic-byte media proxy support; synced Player Grade profiles between Settings and Roster; reserved drill comments strictly for scheduled Session Plans; and preserved left-to-right Roster layout, clean nav headers, silent local/Drive drill auto-sync, and Head Coach drill creation.'
  },
  {
    version: '4.8.8',
    date: '2026-12-17',
    note: 'v4.8.8 Release — Synced from GitHub main: Added web push notification alerts and service worker support, cloud session sync merge/conflict safeguards, live session presence & recovery modals, coach assignments per session block, Team Manager session/profile access updates, calendar top agenda card, Club Hub film sub-tabs, live match stats persistence, and mobile/scrimmage full-screen layout polish.'
  },
  {
    version: '4.9.8',
    date: '2026-12-19',
    note: 'v4.9.8 Release — Global Top-Bar Team Switcher, Roster Stats & Summary & Siri-Style Voice Popout: Moved the team selector dropdown into the top bar above the contextual action bar; renamed Roster Summary to Stats & Summary with Overall & League Game Records (W-D-L, Points, GF, GA, GD, Clean Sheets); wired the 3-pane Roster/Stats & Summary/Attendance view with synced date ranges; and embedded the Hold Voice recorder inside Live Player & Team Notes with a swipe-up bottom popout tray on Lineup, Stats, and full-screen Game Day.'
  }
];

export function loadAndUpgradeVersionHistoryLog(): VersionHistoryEntry[] {
  let versionHistoryLog: VersionHistoryEntry[] = [];
  try {
    const storedLog = JSON.parse(localStorage.getItem('afc_admin_version_log') || '[]');
    versionHistoryLog = Array.isArray(storedLog) ? storedLog : [];
  } catch { /* fall back to default version history */ }

  if (!Array.isArray(versionHistoryLog) || versionHistoryLog.length === 0) {
    versionHistoryLog = DEFAULT_VERSION_HISTORY.map(entry => ({ ...entry }));
    try {
      localStorage.setItem('afc_admin_version_log', JSON.stringify(versionHistoryLog));
    } catch { /* ignore storage quota errors */ }
    return versionHistoryLog;
  }

  let updatedLog = false;
  UPGRADE_CHANGELOG_ENTRIES.forEach(entry => {
    if (!versionHistoryLog.some(existing => existing && existing.version === entry.version)) {
      versionHistoryLog.unshift({ ...entry });
      updatedLog = true;
    }
  });

  if (updatedLog) {
    try {
      localStorage.setItem('afc_admin_version_log', JSON.stringify(versionHistoryLog));
    } catch { /* ignore storage quota errors */ }
  }
  return versionHistoryLog;
}
