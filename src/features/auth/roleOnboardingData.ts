export type RoleOnboardingKey =
  | 'Head Coach'
  | 'Assistant Coach'
  | 'Team Manager'
  | 'Club Admin'
  | 'Player';

export interface RoleOnboardingFeatureItem {
  title: string;
  description: string;
}

export interface RoleOnboardingBlockItem {
  windowLabel: string;
  phaseTitle: string;
  detail: string;
}

export interface RoleOnboardingAuditRow {
  subject: string;
  metricOrStatus: string;
  tierOrScope: string;
  note: string;
}

export type OnboardingPreviewTab =
  | 'calendar'
  | 'builder'
  | 'gameday'
  | 'drills'
  | 'videos'
  | 'roster'
  | 'settings';

export type OnboardingActionTarget = OnboardingPreviewTab | 'learning-suite';

export interface RoleOnboardingStage {
  id: string;
  tabLabel: string;
  stepLabel: string;
  pageName: string;
  previewTab: OnboardingPreviewTab;
  targetSelectors: string[];
  jumpTarget?: OnboardingActionTarget;
  jumpLabel?: string;
  headline: string;
  summary: string;
  actionPrompt: string;
  bullets: string[];
  variant?: 'default' | 'timeline' | 'rubric-table' | 'checkin';
}

export interface RoleOnboardingGuide {
  roleKey: RoleOnboardingKey;
  navLabel: string;
  headline: string;
  subtitle: string;
  badgeText: string;
  appSummary: string;
  rolePurpose: string;
  coreFeatures: RoleOnboardingFeatureItem[];
  whatItLooksLike: string[];
  exampleDisclaimer: string;
  exampleTeamLabel: string;
  exampleTheme: string;
  examplePresentPool: string[];
  exampleAbsences: string[];
  exampleTrialNote: string;
  exampleTimeline: RoleOnboardingBlockItem[];
  exampleTableTitle: string;
  exampleTableHeaders: [string, string, string, string];
  exampleTableRows: RoleOnboardingAuditRow[];
  checkInQuestions: string[];
  primaryActionLabel: string;
  primaryActionTarget: OnboardingActionTarget;
  stages: RoleOnboardingStage[];
}

export const RUBRIC_TIER_LEGEND = [
  {
    range: '1–3',
    label: 'Below Standard',
    tone: 'below',
    summary: 'Early developmental habits; requires direct cues and structured repetition.'
  },
  {
    range: '4–6',
    label: 'Standard / Developing',
    tone: 'standard',
    summary: 'Consistent age-group baseline; executing with periodic coaching reminders.'
  },
  {
    range: '7–9',
    label: 'Exceeding Standard',
    tone: 'exceeding',
    summary: 'Anticipates game speed under pressure and leads execution reliably.'
  }
] as const;

const SHARED_APP_SUMMARY =
  'The Ambassadors FC (AFC) App is a unified coaching, roster, and player-development platform connecting session planning, sideline attendance, present-only scrimmages, matchday lineups, and 1–9 longitudinal athlete growth in one offline-first workspace.';

export const ROLE_ONBOARDING_ORDER: RoleOnboardingKey[] = [
  'Head Coach',
  'Assistant Coach',
  'Team Manager',
  'Club Admin',
  'Player'
];

export const ROLE_ONBOARDING_GUIDES: Record<RoleOnboardingKey, RoleOnboardingGuide> = {
  'Head Coach': {
    roleKey: 'Head Coach',
    navLabel: 'Head Coach',
    headline: 'Head Coach — Session Design, Sideline Flow & 1–9 Development',
    subtitle: 'Lead training sessions, adapt scrimmages from physically present players, and turn observations into 360° IDPs.',
    badgeText: 'Team Coaching Lead',
    appSummary: SHARED_APP_SUMMARY,
    rolePurpose:
      'For a Head Coach, the app centers on preparing structured sessions quickly, adjusting seamlessly on the pitch with present-only scrimmage and game-day lineups, and converting training notes into consistent 1–9 player evaluations and printable IDPs.',
    coreFeatures: [
      {
        title: 'Session Planner, Calendar & Warm-Up Presets',
        description:
          'Build, edit, duplicate, and schedule training blocks; reuse custom or built-in warm-up templates so weekly preparation stays organized.'
      },
      {
        title: 'Drill & Video Libraries',
        description:
          'Pull Technical, Tactical, and Fitness activities with coaching points, variations, bulk link imports, and locked inline video demonstrations.'
      },
      {
        title: 'Present-Only Scrimmage & Game Day Builder',
        description:
          'Track check-ins and absence reasons, build scrimmages strictly from present players (formatted First Name L.), and promote TRIAL players with one click.'
      },
      {
        title: '1–9 Tiered Evaluations & 360° IDPs',
        description:
          'Score across 1–3 (Below Standard), 4–6 (Standard / Developing), and 7–9 (Exceeding Standard) linked to positions, goals, and printable handouts.'
      },
      {
        title: 'Offline-First IndexedDB & App Window',
        description:
          'Cache sessions, drills, and rosters offline with background sync queue, standalone desktop/PWA launch, and full field split-screen support.'
      },
      {
        title: 'Role Guardrails & Account Profile',
        description:
          'Collaborate within team codes (e.g., AFC-1112), preview the restricted Player View (which hides Session Builder), and manage your personal avatar and DOB.'
      }
    ],
    whatItLooksLike: [
      'Review your Calendar Next-Up banner and team schedule before stepping onto the pitch.',
      'Open Session Builder to use AI Synthesize or load a Standard Template and add Technical/Tactical drills.',
      'On Game Day, set formations, manage live subs, and diagram Set-Piece Lab patterns from physically present squads.',
      'Browse Drills & Videos offline, then turn field notes into 1–9 evaluations and printable 360° IDPs on Roster.'
    ],
    exampleDisclaimer:
      'Illustrative Example Only — Swap in any age group, tactical theme, drills, or players for your actual squad.',
    exampleTeamLabel: 'U12 Boys (Team Code: AFC-1112)',
    exampleTheme: 'Playing forward and switching the point under pressure',
    examplePresentPool: ['Jordan M.', 'Liam R.', 'Mateo S.', 'Noah T.', 'Caleb W.', 'Ethan B.', 'Leo G.', 'Owen P.'],
    exampleAbsences: ['Samir K. (excused — school event)', 'Declan H. (unexcused)'],
    exampleTrialNote: 'Maya D. (TRIAL badge — session-isolated until promoted to Master Roster; capture DOB & School on player onboarding)',
    exampleTimeline: [
      { windowLabel: '0:00–0:15', phaseTitle: 'Example Warm-Up', detail: 'Dynamic ball mastery and rondo focused on receiving on the half-turn and early scanning.' },
      { windowLabel: '0:15–0:35', phaseTitle: 'Example Technical / Tactical', detail: 'Small-sided channel-switch drill connecting short passes to find the weak-side switch.' },
      { windowLabel: '0:35–0:55', phaseTitle: 'Example Game-Like Block', detail: 'Directional game to four goals rewarding early switches and angled support runs.' },
      { windowLabel: '0:55–1:15', phaseTitle: 'Example Present-Only Scrimmage', detail: 'Scrimmage built exclusively from physically present players plus TRIAL rotation in live shape.' }
    ],
    exampleTableTitle: 'Example 1–9 Evaluation & IDP Snapshot',
    exampleTableHeaders: ['Player (First Name L.)', 'Scores (1–9)', 'Rubric Tier Bracket', 'Example IDP Priority'],
    exampleTableRows: [
      {
        subject: 'Jordan M.',
        metricOrStatus: 'First Touch: 7 · Switch: 6',
        tierOrScope: 'Standard (4–6) to Exceeding (7–9)',
        note: 'Compose under pressure; look for the far-side switch one pass earlier.'
      },
      {
        subject: 'Mateo S.',
        metricOrStatus: 'First Touch: 5 · Switch: 5',
        tierOrScope: 'Standard / Developing (4–6)',
        note: 'High work rate; scan over shoulder before receiving inside pockets.'
      },
      {
        subject: 'Maya D. (TRIAL)',
        metricOrStatus: 'First Touch: 6 · Switch: 6',
        tierOrScope: 'Standard / Developing (4–6)',
        note: 'Sharp movement off the ball; capture Date of Birth and school if rostered.'
      }
    ],
    checkInQuestions: [
      'Are the 1–3, 4–6, and 7–9 rubric brackets quick to apply between sessions?',
      'Does limiting scrimmage picks strictly to present players plus TRIAL tags match your live field workflow?',
      'Which warm-up presets or drill tags save your staff the most weekly prep time?'
    ],
    primaryActionLabel: 'Open Session Builder',
    primaryActionTarget: 'builder',
    stages: [
      {
        id: 'hc-cal-nextup',
        tabLabel: 'Calendar',
        stepLabel: 'Next-Up',
        pageName: 'Calendar · Next-Up & Views',
        previewTab: 'calendar',
        targetSelectors: ['#calendarNextUpBanner', '.cal-view-switcher', '#calendarMonthLabel'],
        jumpTarget: 'calendar',
        jumpLabel: 'Open Calendar',
        headline: 'Next-Up Banner & Month / Week / Day Views',
        summary: 'See your immediate next practice or match at the top, and switch between Month, Week, and Day layouts.',
        actionPrompt: 'Check the Next-Up banner for quick Launch / Attendance shortcuts, or toggle Month, Week, and Day right here.',
        bullets: [
          'Opens straight to today’s focus so sideline transitions stay fast.',
          'Navigation arrows step smoothly across weeks and months.'
        ]
      },
      {
        id: 'hc-cal-sync',
        tabLabel: 'Calendar',
        stepLabel: 'Bulk & Sync',
        pageName: 'Calendar · Recurring & Sync',
        previewTab: 'calendar',
        targetSelectors: ['#openBulkScheduleModalBtn', '#openCalendarSyncModalBtn', '#tab-calendar .card-header'],
        headline: 'Recurring Trainings & Calendar Feed Sync',
        summary: 'Schedule an entire season of weekly practices at once or import/sync external .ics and CSV team schedules.',
        actionPrompt: 'Tap Recurring Trainings to repeat weekly training slots, or click Sync Calendar to import match dates.',
        bullets: [
          'Supports holiday skip presets so school breaks stay clear.',
          'Every event remains editable directly from the grid.'
        ]
      },
      {
        id: 'hc-cal-grid',
        tabLabel: 'Calendar',
        stepLabel: 'Team Grid',
        pageName: 'Calendar · Team Pills & Schedule Grid',
        previewTab: 'calendar',
        targetSelectors: ['#calendarTeamVisibilityBar', '#calendarGrid'],
        headline: 'Team Color Filters & Schedule Grid',
        summary: 'Filter visible squads (like AFC-1112) with color pills and click any date square to add or open events.',
        actionPrompt: 'Toggle team visibility pills above the grid, or click any day cell to schedule a new practice or match.',
        bullets: [
          'Color-coded event badges distinguish Sessions from Game Days.',
          'Clicking an existing event opens it directly in Builder or Game Day.'
        ]
      },
      {
        id: 'hc-sb-templates',
        tabLabel: 'Session Builder',
        stepLabel: 'AI & Template',
        pageName: 'Session Builder · AI & Templates',
        previewTab: 'builder',
        targetSelectors: ['#openAiSynthesizeModalBtn', '#loadStandardTemplateBtn', '#duplicateCurrentSessionBtn'],
        jumpTarget: 'builder',
        jumpLabel: 'Edit Session',
        headline: 'AI Synthesize & Standard Session Template',
        summary: 'Generate a tailored plan from your Drill Library and player 1–9 rubric gaps, or load the 5-part coaching blueprint in one click.',
        actionPrompt: 'Click AI Synthesize for rubric-guided drill picks, or hit Standard Template to preload Warm-Up, Technical, Scrimmage, and Devotional.',
        bullets: [
          'Duplicate Session clones any favorite plan onto a new date.',
          'Always review AI suggestions and tweak timing to fit your field.'
        ]
      },
      {
        id: 'hc-sb-meta',
        tabLabel: 'Session Builder',
        stepLabel: 'Topic & Meta',
        pageName: 'Session Builder · Session Header',
        previewTab: 'builder',
        targetSelectors: ['#sessionEditableMetaGrid', '#sessionTitleInput', '#sessionTeamSelect'],
        headline: 'Session Topic, Team Code & Total Duration',
        summary: 'Assign your training focus, squad (such as AFC-1112), date, kickoff time, and lead staff while tracking total session minutes.',
        actionPrompt: 'Enter today’s Session Topic and verify the assigned Team and Date in the header banner.',
        bullets: [
          'Monthly DOC themes display automatically below when enabled.',
          'Game Notes recommendations surface patterns from recent matches.'
        ]
      },
      {
        id: 'hc-sb-blocks',
        tabLabel: 'Session Builder',
        stepLabel: 'Blocks',
        pageName: 'Session Builder · Drill & Activity Blocks',
        previewTab: 'builder',
        targetSelectors: ['#quickAddActivityButtons', '#sessionPartsContainer'],
        headline: 'Build Activity Blocks & Warm-Up Presets',
        summary: 'Add Warm-Ups, Technical/Tactical drills, Scrimmages, or Devotionals and adjust minutes, coaching points, and variations.',
        actionPrompt: 'Tap any + Activity button to append a block, link a library drill, or load saved Warm-Up templates.',
        bullets: [
          'Drag or reorder blocks cleanly while minutes auto-sum at the top.',
          'Expand View Sample below for an illustrative 75-minute AFC-1112 block flow.'
        ],
        variant: 'timeline'
      },
      {
        id: 'hc-sb-attendance',
        tabLabel: 'Session Builder',
        stepLabel: 'Check-In & Save',
        pageName: 'Session Builder · Attendance & Save',
        previewTab: 'builder',
        targetSelectors: ['#sessionAttendanceCard', '#markAllPresentBtn', '#saveSessionBtn'],
        headline: 'Present-Only Scrimmages, TRIAL & Save to Calendar',
        summary: 'Check players Present (First Name L.), tag temporary TRIAL guests, and save the finished plan cleanly to your team calendar.',
        actionPrompt: 'Mark arriving athletes Present (or All Present) so scrimmage teams only draw from who is on the pitch, then click Save to Calendar.',
        bullets: [
          'Excused and unexcused absences drop out of scrimmage pools automatically.',
          'TRIAL players stay session-isolated until promoted to Master Roster.'
        ]
      },
      {
        id: 'hc-gd-clock',
        tabLabel: 'Game Day',
        stepLabel: 'Clock & Score',
        pageName: 'Game Day · Match Clock & Copy Lineup',
        previewTab: 'gameday',
        targetSelectors: ['#matchClockBox', '#copyLastGameLineupBtn', '#saveGameBtn'],
        jumpTarget: 'gameday',
        jumpLabel: 'Open Game Day',
        headline: 'Match Clock, Live Scoreboard & Copy Last Lineup',
        summary: 'Run the live match timer, track Goals For / Against, and pull forward your starting shape from the previous game.',
        actionPrompt: 'Click Copy Last Game’s Lineup before kickoff to preload your previous shape, or Start the match clock when play begins.',
        bullets: [
          'Save Game to Calendar keeps full match history attached to your squad.',
          'Includes opponent, field location, and kickoff metadata.'
        ]
      },
      {
        id: 'hc-gd-pitch',
        tabLabel: 'Game Day',
        stepLabel: 'Pitch & Shape',
        pageName: 'Game Day · Interactive Lineup Pitch',
        previewTab: 'gameday',
        targetSelectors: ['#gameFormationSelect', '#gamePitchContainer', '#openLargeGamePitchBtn'],
        headline: '1st/2nd Half Formations & Larger Split-Screen View',
        summary: 'Drag First Name L. players onto 7v7, 9v9, or 11v11 tactical slots, toggle opponent shape overlays, and copy 1st to 2nd half.',
        actionPrompt: 'Pick a Formation, click Auto-Fill Roster or drag bench tokens onto the pitch, and use Larger View for big-screen sideline control.',
        bullets: [
          'Switch cleanly between 1st Half and 2nd Half starting XI.',
          'Works offline in IndexedDB with zero field signal.'
        ]
      },
      {
        id: 'hc-gd-subs',
        tabLabel: 'Game Day',
        stepLabel: 'Subs & Notes',
        pageName: 'Game Day · Fitness, Subs & Halftime',
        previewTab: 'gameday',
        targetSelectors: ['#fitnessRotationPlannerBox', '#logSubBtn', '#halftimeTalkInput'],
        headline: 'Fitness Rotation Planner, Live Subs & Halftime Notes',
        summary: 'Monitor playing minutes, log minute-stamped Off/On substitutions, and capture halftime adjustments and post-game priorities.',
        actionPrompt: 'Select Off / On players and click + Sub to record exact match minutes, then jot key Post-Game focus points for next training.',
        bullets: [
          'Logged match minutes roll into Team Attendance & Load Summaries.',
          'Post-Game notes surface automatically in Session Builder as coaching prompts.'
        ]
      },
      {
        id: 'hc-gd-setpieces',
        tabLabel: 'Game Day',
        stepLabel: 'Set Pieces & Pool',
        pageName: 'Game Day · Set-Piece Lab & Availability',
        previewTab: 'gameday',
        targetSelectors: ['#gameSetPieceLabCard', '#gameRosterTitle'],
        headline: 'Set-Piece Lab & Matchday Availability Pool',
        summary: 'Diagram corner kicks, free kicks, and throw-ins on the tactical board while syncing Present/Injured availability.',
        actionPrompt: 'Drop zone pins in Set-Piece Lab for corners/restarts, and tap Match Training Attendance to sync availability.',
        bullets: [
          'Flags Limited / Injured players clearly before substitution calls.',
          'Saves set-piece notes alongside the match sheet.'
        ]
      },
      {
        id: 'hc-dr-filter',
        tabLabel: 'Drills',
        stepLabel: 'Filter Drills',
        pageName: 'Drills · Search, Categories & Tags',
        previewTab: 'drills',
        targetSelectors: ['#drillSearchInput', '#drillCategoryFilter', '#drillTagFilter'],
        jumpTarget: 'drills',
        jumpLabel: 'Browse Drills',
        headline: 'Filter Club Drills by Category & #Tags',
        summary: 'Search Technical, Tactical, and Fitness drills synced from your club sheet and filter by sub-category or skill #tags.',
        actionPrompt: 'Type a skill keyword in Search or filter by Category and #Tag to pinpoint activities for tonight’s topic.',
        bullets: [
          'Instant offline filtering backed by IndexedDB caching.',
          'Supports ranked drill ordering for favorite club staples.'
        ]
      },
      {
        id: 'hc-dr-grid',
        tabLabel: 'Drills',
        stepLabel: 'Drill Cards',
        pageName: 'Drills · Coaching Cues & Sheet Sync',
        previewTab: 'drills',
        targetSelectors: ['#drillLibraryGrid', '#drillLibraryContentCard'],
        headline: 'Coaching Points, Progressions & One-Click Add',
        summary: 'Inspect setup dimensions, coaching cues, progressions, and hover-zoom diagrams—then drop any card straight into Session Builder.',
        actionPrompt: 'Click any drill card to view full coaching points and linked video, or add it directly into your active session.',
        bullets: [
          'Rubric-gap recommendations suggest drills tied to team 1–9 weaknesses.',
          'Every card renders cleanly in light and dark mode.'
        ]
      },
      {
        id: 'hc-vid-library',
        tabLabel: 'Videos',
        stepLabel: 'Film Library',
        pageName: 'Videos · Locked Inline Film',
        previewTab: 'videos',
        targetSelectors: ['#videoSearchInput', '#videoCategoryFilter', '#videoLibraryGrid'],
        jumpTarget: 'videos',
        jumpLabel: 'Open Videos',
        headline: 'Watch & Share Locked Inline Video Clips',
        summary: 'Keep club instructional film gated behind team codes while playing Technical and Tactical clips smoothly inside the app.',
        actionPrompt: 'Search clips by title or #tag and preview inline demonstrations to verify cues before sending them to players.',
        bullets: [
          'Locked playback keeps focus inside the AFC workspace.',
          'Team-code protection blocks unauthorized external sharing.'
        ]
      },
      {
        id: 'hc-ros-filters',
        tabLabel: 'Roster',
        stepLabel: 'Roster Filter',
        pageName: 'Roster · Add Players & Filter Chips',
        previewTab: 'roster',
        targetSelectors: ['#masterNewPlayerNameInput', '#masterRosterFilterPills', '#masterRosterReviewProgressChip'],
        jumpTarget: 'roster',
        jumpLabel: 'Open Roster',
        headline: 'Add Players, Track Review Progress & Filter',
        summary: 'Add athletes with jersey numbers and positions, track how many players have current evaluations, and filter Needs Review.',
        actionPrompt: 'Use Needs Review to find athletes awaiting 1–9 feedback, or type Name, #Jersey & Positions above to add a rostered player.',
        bullets: [
          'Displays players consistently as First Name L. across views.',
          'One-click promotion moves TRIAL players onto the Master Roster.'
        ]
      },
      {
        id: 'hc-ros-eval',
        tabLabel: 'Roster',
        stepLabel: '1–9 & 360° IDP',
        pageName: 'Roster · 1–9 Rubric & 360° Profiles',
        previewTab: 'roster',
        targetSelectors: ['#masterRosterGrid', '#tab-roster .card'],
        headline: 'Score 1–9 Rubric Tiers & Print 360° IDPs',
        summary: 'Open any player card to rate Technical/Tactical/Physical/Psychological habits across 1–3, 4–6, and 7–9 tiers and print formal IDPs.',
        actionPrompt: 'Click a player card on the grid to inspect their 360° profile, log 1–9 ratings, verify DOB & School, and generate an IDP handout.',
        bullets: [
          '1–3 Below Standard · 4–6 Developing · 7–9 Exceeding Standard.',
          'Expand View Sample below for an illustrative AFC-1112 IDP snapshot.'
        ],
        variant: 'rubric-table'
      },
      {
        id: 'hc-ros-load',
        tabLabel: 'Roster',
        stepLabel: 'Load & Seasons',
        pageName: 'Roster · Attendance Load & Seasons',
        previewTab: 'roster',
        targetSelectors: ['#openRosterLoadSummaryBtn', '#openSeasonManagerModalBtn'],
        headline: 'Player Load Summary & Multi-Season Archives',
        summary: 'Audit attendance rates, training minutes, and matchday volume across the squad—and archive completed seasons safely.',
        actionPrompt: 'Tap Attendance Summary to inspect player workload totals, or open Seasons & Archive to switch between active and archived years.',
        bullets: [
          'Keeps multi-year evaluation history preserved across rollovers.',
          'Separates excused absences cleanly in attendance logs.'
        ]
      },
      {
        id: 'hc-set-profile',
        tabLabel: 'Settings',
        stepLabel: 'My Account',
        pageName: 'Settings · Signed-In Account Editor',
        previewTab: 'settings',
        targetSelectors: ['#userPersonalProfileSection', '#userProfileAvatarPreview', '#saveUserPersonalProfileBtn'],
        jumpTarget: 'settings',
        jumpLabel: 'Open Settings',
        headline: 'Personal Avatar & DOB (Separate from Club Branding)',
        summary: 'Update your own coach headshot and validated Date of Birth here—strictly separate from official club crests (School is Player-only).',
        actionPrompt: 'Upload a personal photo and enter your Date of Birth, then click Save Profile.',
        bullets: [
          'Non-player accounts stay focused without School clutter.',
          'Saves offline in IndexedDB and syncs cleanly across sessions.'
        ]
      },
      {
        id: 'hc-set-teams',
        tabLabel: 'Settings',
        stepLabel: 'Teams & Theme',
        pageName: 'Settings · Teams, Theme & Alerts',
        previewTab: 'settings',
        targetSelectors: ['#settingsAccessibleTeamsList', '#settingsAppearanceAndAlertsRow'],
        headline: 'Team Codes, Light/Dark Theme & Practice Alerts',
        summary: 'Check assigned team workspaces (like AFC-1112), join a squad by code, switch System/Light/Dark appearance, and tune alerts.',
        actionPrompt: 'Verify your accessible teams and appearance mode here, then click Finish to jump back to Session Builder.',
        bullets: [
          'System theme auto-follows device light/dark settings.',
          'Expand Check-In Questions below before wrapping up.'
        ],
        variant: 'checkin'
      }
    ]
  },

  'Assistant Coach': {
    roleKey: 'Assistant Coach',
    navLabel: 'Assistant Coach',
    headline: 'Assistant Coach — Station Execution & Sideline Observation',
    subtitle: 'Stay aligned with the Head Coach plan, manage sideline groups, and log crisp 1–9 observations.',
    badgeText: 'Station & Observation Lead',
    appSummary: SHARED_APP_SUMMARY,
    rolePurpose:
      'For an Assistant Coach, the app gives field-ready alignment with the Head Coach plan, fast attendance and present-only scrimmage support, and structured space to record player strengths and focus areas without administrative clutter.',
    coreFeatures: [
      {
        title: 'Shared Session Timeline & Warm-Ups',
        description:
          'Review upcoming training blocks, warm-up timing, and station coaching cues before players step onto the grass.'
      },
      {
        title: 'Matchday Support & Live Subs',
        description:
          'Track match clock, halftime notes, fitness availability, and substitution minutes cleanly from the sideline.'
      },
      {
        title: 'Drill Cues & Inline Film Access',
        description:
          'Check drill setup notes, progression variations, and locked inline video demos right from your phone or tablet.'
      },
      {
        title: '1–9 Station Ratings & Feedback Notes',
        description:
          'Contribute concrete station observations across 1–3 (Below Standard), 4–6 (Standard / Developing), and 7–9 (Exceeding Standard).'
      },
      {
        title: 'Reliable Offline Sideline Sync',
        description:
          'Keep notes, drill diagrams, and attendance accessible in IndexedDB even when field cell signal drops.'
      },
      {
        title: 'Team-Scoped Permissions & Account Profile',
        description:
          'Work inside assigned team workspaces (e.g., AFC-1112) and manage your personal avatar and Date of Birth.'
      }
    ],
    whatItLooksLike: [
      'Open Calendar to check today’s Next-Up focus, times, and assigned teams.',
      'Step into Session Builder to review station timings, coaching bullets, and log sideline attendance.',
      'Support Game Day rotations, halftime notes, and live subs alongside the Head Coach.',
      'Reference Drills and Videos offline, log 1–9 observations on Roster, and keep your photo updated in Settings.'
    ],
    exampleDisclaimer:
      'Illustrative Example Only — Designed to show station observation flow rather than prescribe fixed drills.',
    exampleTeamLabel: 'U12 Boys (Team Code: AFC-1112)',
    exampleTheme: 'Channel-switch station leadership & live scanning cues',
    examplePresentPool: ['Jordan M.', 'Liam R.', 'Mateo S.', 'Noah T.', 'Caleb W.', 'Ethan B.', 'Leo G.', 'Owen P.'],
    exampleAbsences: ['Samir K. (excused — school event)', 'Declan H. (unexcused)'],
    exampleTrialNote: 'Maya D. (TRIAL badge — included in station rotation and flagged for post-session Head Coach review)',
    exampleTimeline: [
      { windowLabel: '0:00–0:15', phaseTitle: 'Example Warm-Up', detail: 'Support dynamic movement tempo and remind players to scan before receiving.' },
      { windowLabel: '0:15–0:35', phaseTitle: 'Example Station Lead', detail: 'Run channel-switch grid; reinforce body shape and crisp passing weight.' },
      { windowLabel: '0:35–0:55', phaseTitle: 'Example Game-Like Block', detail: 'Track how frequently players spot the far switch instead of forcing central traffic.' },
      { windowLabel: '0:55–1:15', phaseTitle: 'Example Present-Only Scrimmage', detail: 'Co-manage rotations from confirmed present players and note standout habits.' }
    ],
    exampleTableTitle: 'Example Station Observation Log (1–9 Tiers)',
    exampleTableHeaders: ['Player (First Name L.)', 'Station Execution', 'Tier Bracket', 'Example Sideline Note'],
    exampleTableRows: [
      {
        subject: 'Jordan M.',
        metricOrStatus: '7 / 9',
        tierOrScope: 'Exceeding Standard (7–9)',
        note: 'Consistent pass weight when switching sides under immediate press.'
      },
      {
        subject: 'Mateo S.',
        metricOrStatus: '5 / 9',
        tierOrScope: 'Standard / Developing (4–6)',
        note: 'Good recovery runs; needs earlier head-up scan prior to first touch.'
      },
      {
        subject: 'Maya D. (TRIAL)',
        metricOrStatus: '6 / 9',
        tierOrScope: 'Standard / Developing (4–6)',
        note: 'Quick first step and vocal communication throughout scrimmage blocks.'
      }
    ],
    checkInQuestions: [
      'Was mapping live field execution to 1–3, 4–6, and 7–9 tiers effortless during station transitions?',
      'Did First Name L. labels make sideline tracking faster in small-sided grids?',
      'What shorthand note tools would help you hand observations back to the Head Coach quicker?'
    ],
    primaryActionLabel: 'View Team Calendar',
    primaryActionTarget: 'calendar',
    stages: [
      {
        id: 'ac-cal-nextup',
        tabLabel: 'Calendar',
        stepLabel: 'Next-Up',
        pageName: 'Calendar · Practice Preview',
        previewTab: 'calendar',
        targetSelectors: ['#calendarNextUpBanner', '.cal-view-switcher'],
        jumpTarget: 'calendar',
        jumpLabel: 'Open Calendar',
        headline: 'Check Today’s Next-Up Session Before Arrival',
        summary: 'Quickly see tonight’s topic, start time, and field across teams linked to your team code (like AFC-1112).',
        actionPrompt: 'Review the Next-Up banner above or toggle Week/Day view to preview tonight’s practice window.',
        bullets: [
          'Opens straight to today’s plan for fast pre-practice alignment.',
          'One click launches the shared Session Builder sheet.'
        ]
      },
      {
        id: 'ac-cal-grid',
        tabLabel: 'Calendar',
        stepLabel: 'Schedule Grid',
        pageName: 'Calendar · Squad Filters & Grid',
        previewTab: 'calendar',
        targetSelectors: ['#calendarTeamVisibilityBar', '#calendarGrid'],
        headline: 'Filter Squads & Open Any Practice or Match',
        summary: 'Focus the calendar on your assigned team pills and open scheduled sessions or matches straight from the grid.',
        actionPrompt: 'Click any scheduled training event on the grid to inspect station timing and coaching bullets.',
        bullets: [
          'Caches full schedule snapshots offline in IndexedDB.',
          'Distinguishes training sessions from matchdays at a glance.'
        ]
      },
      {
        id: 'ac-sb-stations',
        tabLabel: 'Session Builder',
        stepLabel: 'Station Blocks',
        pageName: 'Session Builder · Station Cues',
        previewTab: 'builder',
        targetSelectors: ['#sessionEditableMetaGrid', '#sessionPartsContainer'],
        jumpTarget: 'builder',
        jumpLabel: 'Open Plan',
        headline: 'Follow Station Cues, Setup & Timings',
        summary: 'Read Head Coach session priorities, block durations, and field organization points right from your phone or tablet.',
        actionPrompt: 'Scroll through the Session Parts below to confirm your station layout and key coaching points.',
        bullets: [
          'Clear breakdown keeps coaches on the exact same page.',
          'Expand View Sample below for an illustrative 75-min station rhythm.'
        ],
        variant: 'timeline'
      },
      {
        id: 'ac-sb-attendance',
        tabLabel: 'Session Builder',
        stepLabel: 'Check-Ins',
        pageName: 'Session Builder · Attendance & TRIAL',
        previewTab: 'builder',
        targetSelectors: ['#sessionAttendanceCard', '#markAllPresentBtn'],
        headline: 'Log Sideline Arrivals & TRIAL Guests',
        summary: 'Help mark arrivals Present (First Name L.) and keep TRIAL players grouped properly for present-only scrimmages.',
        actionPrompt: 'Tap Present on arriving athletes or log excused/unexcused notes so scrimmage pools stay accurate.',
        bullets: [
          'Absent athletes automatically filter out of scrimmage selections.',
          'Updates sync smoothly even with patchy field Wi-Fi.'
        ]
      },
      {
        id: 'ac-gd-pitch',
        tabLabel: 'Game Day',
        stepLabel: 'Lineups & Clock',
        pageName: 'Game Day · Pitch & Clock',
        previewTab: 'gameday',
        targetSelectors: ['#matchClockBox', '#gameFormationSelect', '#gamePitchContainer'],
        jumpTarget: 'gameday',
        jumpLabel: 'Open Game Day',
        headline: 'Support Formations & Live Match Clock',
        summary: 'View 1st/2nd half tactical shapes, bench order, and opponent shape overlays directly from the technical area.',
        actionPrompt: 'Check the active Formation and Bench list here to keep warm-up subs ready before rotations.',
        bullets: [
          'Switch cleanly between 1st Half and 2nd Half views.',
          'Works cleanly on mobile screens on the touchline.'
        ]
      },
      {
        id: 'ac-gd-subs',
        tabLabel: 'Game Day',
        stepLabel: 'Subs & Pool',
        pageName: 'Game Day · Subs & Availability',
        previewTab: 'gameday',
        targetSelectors: ['#fitnessRotationPlannerBox', '#logSubBtn', '#gameRosterTitle'],
        headline: 'Track Fitness Flags, Live Subs & Halftime Cues',
        summary: 'Help log minute-by-minute substitutions and verify player availability flags so coaching calls stay sharp.',
        actionPrompt: 'Log Off/On substitutions with match minutes here or note key halftime observations for the Head Coach.',
        bullets: [
          'Tracks player match minutes automatically for workload summaries.',
          'Captures concrete game-speed moments for weekly training.'
        ]
      },
      {
        id: 'ac-dr-grid',
        tabLabel: 'Drills',
        stepLabel: 'Drill Cues',
        pageName: 'Drills · Station Progressions',
        previewTab: 'drills',
        targetSelectors: ['#drillSearchInput', '#drillCategoryFilter', '#drillLibraryGrid'],
        jumpTarget: 'drills',
        jumpLabel: 'Browse Drills',
        headline: 'Pull Station Setup Notes & Variations',
        summary: 'Search club-approved Technical and Tactical drills for progression ideas, constraint tweaks, and coaching language.',
        actionPrompt: 'Search or filter drills by Category below to review progression options before leading your group.',
        bullets: [
          'Cached offline in IndexedDB for sideline lookups.',
          'Includes quick diagram previews and coaching cues.'
        ]
      },
      {
        id: 'ac-vid-grid',
        tabLabel: 'Videos',
        stepLabel: 'Film Cues',
        pageName: 'Videos · Inline Coaching Film',
        previewTab: 'videos',
        targetSelectors: ['#videoSearchInput', '#videoCategoryFilter', '#videoLibraryGrid'],
        jumpTarget: 'videos',
        jumpLabel: 'Open Film',
        headline: 'Preview Locked Film Demos Anywhere',
        summary: 'Watch short inline skill demonstrations before practice so your visual demonstrations match the club model.',
        actionPrompt: 'Search by skill or #tag below to verify body-shape cues before stepping onto the pitch.',
        bullets: [
          'Plays cleanly inline behind team-code access.',
          'Matches drills and coaching terminology across squads.'
        ]
      },
      {
        id: 'ac-ros-eval',
        tabLabel: 'Roster',
        stepLabel: '1–9 Notes',
        pageName: 'Roster · 1–9 Station Observations',
        previewTab: 'roster',
        targetSelectors: ['#masterRosterFilterPills', '#masterRosterGrid'],
        jumpTarget: 'roster',
        jumpLabel: 'Open Roster',
        headline: 'Turn Station Moments into 1–9 Feedback',
        summary: 'Filter Needs Review and click any First Name L. player card to score 1–3, 4–6, and 7–9 tiers and log real field notes.',
        actionPrompt: 'Click any player on the Roster grid to record station ratings and concise coaching notes for their 360° IDP.',
        bullets: [
          'Helps Head Coach balance evaluations across every group.',
          'Tap View Sample below for an example station observation table.'
        ],
        variant: 'rubric-table'
      },
      {
        id: 'ac-ros-load',
        tabLabel: 'Roster',
        stepLabel: 'Load Summary',
        pageName: 'Roster · Attendance & Workload',
        previewTab: 'roster',
        targetSelectors: ['#openRosterLoadSummaryBtn', '#masterRosterReviewProgressChip'],
        headline: 'Monitor Attendance & Review Progress',
        summary: 'Check team review completion chips and inspect attendance consistency alongside matchday volume.',
        actionPrompt: 'Open Attendance Summary to spot high-attendance streaks or recent absence trends in your squad.',
        bullets: [
          'Surfaces athletes needing follow-up evaluations cleanly.',
          'Keeps station logs aligned with multi-season player history.'
        ]
      },
      {
        id: 'ac-set-profile',
        tabLabel: 'Settings',
        stepLabel: 'My Account',
        pageName: 'Settings · Signed-In Account',
        previewTab: 'settings',
        targetSelectors: ['#userPersonalProfileSection', '#userProfileAvatarPreview', '#saveUserPersonalProfileBtn'],
        jumpTarget: 'settings',
        jumpLabel: 'Edit Profile',
        headline: 'Update Your Personal Photo & DOB',
        summary: 'Upload your personal coaching photo and Date of Birth here—isolated from Club Branding (School is for player profiles only).',
        actionPrompt: 'Upload an avatar or enter your Date of Birth inside Signed-In Account, then click Save Profile.',
        bullets: [
          'Edits persist offline and queue automatically to cloud sync.',
          'Personal avatars never alter club crest assets.'
        ]
      },
      {
        id: 'ac-set-teams',
        tabLabel: 'Settings',
        stepLabel: 'Access & Theme',
        pageName: 'Settings · Teams, Theme & Alerts',
        previewTab: 'settings',
        targetSelectors: ['#settingsAccessibleTeamsList', '#settingsAppearanceAndAlertsRow'],
        headline: 'Team Workspaces, Appearance & Alerts',
        summary: 'Confirm assigned teams, adjust Light / Dark / System appearance for bright sun or night fields, and verify practice notifications.',
        actionPrompt: 'Pick your preferred theme mode below and expand Check-In Questions for a fast onboarding review.',
        bullets: [
          'Discord-style Dark theme boosts contrast under stadium lights.',
          'Expand Check-In Questions below before clicking Finish.'
        ],
        variant: 'checkin'
      }
    ]
  },

  'Team Manager': {
    roleKey: 'Team Manager',
    navLabel: 'Team Manager',
    headline: 'Team Manager — Squad Readiness, Attendance & Logistics',
    subtitle: 'Keep attendance, excused absences, trial onboarding details, and matchday pools spotless for staff.',
    badgeText: 'Squad Operations & Logistics',
    appSummary: SHARED_APP_SUMMARY,
    rolePurpose:
      'For a Team Manager, the app streamlines squad check-ins, excused/unexcused absence logging, TRIAL player readiness, and matchday lineup coordination so coaches can focus 100% on coaching on the pitch.',
    coreFeatures: [
      {
        title: 'Team Calendar & Arrival Logistics',
        description:
          'Monitor training dates, field locations, kickoff times, and sync team calendar feeds across every squad you manage.'
      },
      {
        title: 'Attendance & Excused Absence Reasons',
        description:
          'Mark arrivals quickly, log excused reasons (school events, travel, injury), and filter absent players out of live scrimmage pools automatically.'
      },
      {
        title: 'Game Day Logistics & Fitness Readiness',
        description:
          'Verify kickoff times, field numbers, jerseys, and training-to-matchday attendance carryover in seconds.'
      },
      {
        title: 'TRIAL Player Tracking & Roster Onboarding',
        description:
          'Spot session-isolated TRIAL badges immediately and capture Date of Birth and School details when players join the Master Roster.'
      },
      {
        title: 'Focused Workspace Scope & Offline Persistence',
        description:
          'Stay focused on schedules, sessions, game logistics, and rosters (technical Drill/Video libraries stay hidden unless unlocked) with IndexedDB offline resilience.'
      },
      {
        title: 'Personal Account Settings',
        description:
          'Manage your personal avatar and Date of Birth cleanly inside Signed-In Account without affecting club logos or crest assets.'
      }
    ],
    whatItLooksLike: [
      'Filter Calendar by team pills and confirm upcoming practice or game dates, field locations, and feed syncs.',
      'Check Session Builder arrival check-ins and confirm excused absence notes before scrimmages begin.',
      'Verify Game Day kickoff times, field details, and Match Training Attendance carryover for coaches.',
      'Manage Master Roster check-ins, TRIAL onboarding (DOB & School), Attendance Summaries, and your own Account profile.'
    ],
    exampleDisclaimer:
      'Illustrative Example Only — Shows squad readiness and logistics flow using sample roster details.',
    exampleTeamLabel: 'U12 Boys (Team Code: AFC-1112)',
    exampleTheme: 'Evening training check-in, absence tracking & profile readiness',
    examplePresentPool: ['Jordan M.', 'Liam R.', 'Mateo S.', 'Noah T.', 'Caleb W.', 'Ethan B.', 'Leo G.', 'Owen P.'],
    exampleAbsences: ['Samir K. (excused — school event)', 'Declan H. (unexcused)'],
    exampleTrialNote: 'Maya D. (TRIAL badge — session-isolated until promoted to roster; capture Date of Birth & School on player onboarding)',
    exampleTimeline: [
      { windowLabel: '0:00–0:15', phaseTitle: 'Arrival & Warm-Up Window', detail: 'Confirm late arrivals and finalize sideline check-ins as players begin warm-ups.' },
      { windowLabel: '0:15–0:35', phaseTitle: 'Technical / Tactical Window', detail: 'Update absence reasons and availability statuses so staff stay informed.' },
      { windowLabel: '0:35–0:55', phaseTitle: 'Game-Like Prep', detail: 'Verify jersey numbers, fitness notes, and any TRIAL player onboarding details.' },
      { windowLabel: '0:55–1:15', phaseTitle: 'Present-Only Scrimmage Pool', detail: 'Provide confirmed on-site players so scrimmage teams reflect exact attendance.' }
    ],
    exampleTableTitle: 'Example Squad & Profile Readiness Log',
    exampleTableHeaders: ['Player (First Name L.)', 'Check-In Status', 'Pool Status', 'Profile Readiness Note'],
    exampleTableRows: [
      {
        subject: 'Jordan M.',
        metricOrStatus: 'Present',
        tierOrScope: 'Active Scrimmage Pool',
        note: 'Profile complete (DOB & school recorded on player record).'
      },
      {
        subject: 'Samir K.',
        metricOrStatus: 'Absent (Excused)',
        tierOrScope: 'Excluded from Pool',
        note: 'School event logged; preserved in long-term attendance history.'
      },
      {
        subject: 'Maya D.',
        metricOrStatus: 'Present (TRIAL)',
        tierOrScope: 'Session-Isolated Guest',
        note: 'Capture Date of Birth and School on player profile if promoted to Master Roster.'
      }
    ],
    checkInQuestions: [
      'Did separating present players, excused/unexcused absences, and TRIAL players keep check-ins effortless?',
      'Were First Name L. labels fast to scan when confirming arrivals on mobile?',
      'What matchday logistics detail would further streamline your pre-game prep?'
    ],
    primaryActionLabel: 'Open Game Day & Roster',
    primaryActionTarget: 'gameday',
    stages: [
      {
        id: 'tm-cal-grid',
        tabLabel: 'Calendar',
        stepLabel: 'Team Schedule',
        pageName: 'Calendar · Squad Filters & Grid',
        previewTab: 'calendar',
        targetSelectors: ['#calendarTeamVisibilityBar', '#calendarGrid', '#calendarNextUpBanner'],
        jumpTarget: 'calendar',
        jumpLabel: 'Open Calendar',
        headline: 'Filter Team Schedules & Confirm Field Times',
        summary: 'See practices and matches across every squad you manage, and filter cleanly using colored team pills.',
        actionPrompt: 'Use the team filter pills above the calendar grid to double-check dates, field locations, and start times before families travel.',
        bullets: [
          'Tactical Drill and Video tabs stay tucked away unless unlocked.',
          'Click any scheduled item to confirm time and field details.'
        ]
      },
      {
        id: 'tm-cal-sync',
        tabLabel: 'Calendar',
        stepLabel: 'Sync & Views',
        pageName: 'Calendar · Sync & Views',
        previewTab: 'calendar',
        targetSelectors: ['#openCalendarSyncModalBtn', '.cal-view-switcher', '#openBulkScheduleModalBtn'],
        headline: 'Switch Week/Day Views & Sync Team Calendars',
        summary: 'Toggle Month, Week, or Day logistics views and import .ics or CSV schedules in seconds.',
        actionPrompt: 'Tap Week view when coordinating weekend tournaments, or click Sync Calendar to import league fixtures.',
        bullets: [
          'Keeps families and staff working from one unified schedule.',
          'Recurring Trainings quickly updates weekly field blocks.'
        ]
      },
      {
        id: 'tm-sb-attendance',
        tabLabel: 'Session Builder',
        stepLabel: 'Check-Ins',
        pageName: 'Session Builder · Practice Attendance',
        previewTab: 'builder',
        targetSelectors: ['#sessionAttendanceCard', '#markAllPresentBtn', '#sessionEditableMetaGrid'],
        jumpTarget: 'builder',
        jumpLabel: 'Open Session',
        headline: 'Run Practice Check-Ins & Log Excused Absences',
        summary: 'Check arriving players Present (First Name L.), record excused absence notes (school, travel, injury), and tag TRIAL guests.',
        actionPrompt: 'Use Session Attendance below to update present vs. excused players so coaches’ scrimmage pools adjust automatically.',
        bullets: [
          'Separates excused and unexcused absences accurately.',
          'Expand View Sample below to see an example 75-min check-in flow.'
        ],
        variant: 'timeline'
      },
      {
        id: 'tm-gd-logistics',
        tabLabel: 'Game Day',
        stepLabel: 'Kickoff Info',
        pageName: 'Game Day · Kickoff & Field Logistics',
        previewTab: 'gameday',
        targetSelectors: ['#gameLocationInput', '#gameTimeInput', '#gameOpponentInput'],
        jumpTarget: 'gameday',
        jumpLabel: 'Open Game Day',
        headline: 'Confirm Opponent, Kickoff Time & Field Number',
        summary: 'Verify matchday metadata—opponent, date, kickoff time, and complex field number—so every family and coach stays synced.',
        actionPrompt: 'Double-check Kickoff Time and Field / Location above, then tap Save Game to Calendar if anything changed.',
        bullets: [
          'Works offline in IndexedDB even at remote tournament complexes.',
          'Supports pulling forward last match templates cleanly.'
        ]
      },
      {
        id: 'tm-gd-pool',
        tabLabel: 'Game Day',
        stepLabel: 'Availability',
        pageName: 'Game Day · Availability & Fitness',
        previewTab: 'gameday',
        targetSelectors: ['#copyTrainingRosterToGameBtn', '#gameRosterTitle', '#gameRosterGrid'],
        headline: 'Sync Training Attendance & Fitness Availability',
        summary: 'Carry over practice availability onto matchday in one click and highlight Limited/Injured notes for coaches.',
        actionPrompt: 'Click Match Training Attendance to prefill who is available, and flag any travel or injury absences below.',
        bullets: [
          'Gives coaching staff an accurate active matchday pool.',
          'Displays players cleanly in First Name L. format.'
        ]
      },
      {
        id: 'tm-ros-players',
        tabLabel: 'Roster',
        stepLabel: 'TRIAL & Profiles',
        pageName: 'Roster · Roster & TRIAL Onboarding',
        previewTab: 'roster',
        targetSelectors: ['#masterNewPlayerNameInput', '#masterRosterGrid'],
        jumpTarget: 'roster',
        jumpLabel: 'Open Roster',
        headline: 'Track Rostered Players & Capture TRIAL Onboarding',
        summary: 'Monitor active roster cards, inspect profile completeness, and capture Date of Birth and School when TRIAL athletes join.',
        actionPrompt: 'Click any player card below to verify jersey details, Date of Birth, and School readiness (only players track School).',
        bullets: [
          'TRIAL guests remain isolated until promoted by coaches.',
          'Expand View Sample below for the AFC-1112 profile readiness log.'
        ],
        variant: 'rubric-table'
      },
      {
        id: 'tm-ros-summary',
        tabLabel: 'Roster',
        stepLabel: 'Attendance Log',
        pageName: 'Roster · Attendance Summary',
        previewTab: 'roster',
        targetSelectors: ['#openRosterLoadSummaryBtn', '#openSeasonManagerModalBtn'],
        headline: 'Audit Squad Attendance Summary & Archives',
        summary: 'Pull full attendance histories—counting present days, excused absences, and unexcused misses across the season.',
        actionPrompt: 'Tap Attendance Summary above to inspect seasonal attendance rates or switch archived season views.',
        bullets: [
          'Preserves excused vs. unexcused distinctions cleanly.',
          'Supports smooth multi-season roster continuity.'
        ]
      },
      {
        id: 'tm-set-profile',
        tabLabel: 'Settings',
        stepLabel: 'My Account',
        pageName: 'Settings · Signed-In Account',
        previewTab: 'settings',
        targetSelectors: ['#userPersonalProfileSection', '#userProfileAvatarPreview', '#saveUserPersonalProfileBtn'],
        jumpTarget: 'settings',
        jumpLabel: 'Edit Profile',
        headline: 'Update Your Personal Photo & Date of Birth',
        summary: 'Keep your manager avatar and Date of Birth updated cleanly—separate from Club Branding (School is Player-only).',
        actionPrompt: 'Upload your personal photo or update your Date of Birth in Signed-In Account, then click Save Profile.',
        bullets: [
          'Changes save offline first and queue automatically to cloud sync.',
          'Non-player views stay uncluttered without School fields.'
        ]
      },
      {
        id: 'tm-set-teams',
        tabLabel: 'Settings',
        stepLabel: 'Teams & Theme',
        pageName: 'Settings · Team Access & Preferences',
        previewTab: 'settings',
        targetSelectors: ['#settingsAccessibleTeamsList', '#joinTeamWithCodeBtn', '#settingsAppearanceAndAlertsRow'],
        headline: 'Manage Team Codes, Appearance & Alerts',
        summary: 'Review assigned teams, join another team using its code, and pick Light / Dark / System theme plus event alerts.',
        actionPrompt: 'Check your accessible teams or tap + Join with Code, and expand Check-In Questions below before clicking Finish.',
        bullets: [
          'System appearance syncs automatically with your phone or laptop.',
          'Click Finish to jump straight to Game Day readiness.'
        ],
        variant: 'checkin'
      }
    ]
  },

  'Club Admin': {
    roleKey: 'Club Admin',
    navLabel: 'Club Admin & Dev',
    headline: 'Club Admin / Director — Governance, Role Preview & Developer Oversight',
    subtitle: 'Oversee every coaching tab plus team codes, invites, 5-role preview, club branding, DOC standards, and backups.',
    badgeText: 'DEVELOPER · Club Governance',
    appSummary: SHARED_APP_SUMMARY,
    rolePurpose:
      'For Club Admin / Director (alongside Developer oversight in Settings and hosting), the app lets you audit every coaching tab in real time and centralize access approvals, editable team codes, 5-role previews, DOC curriculum standards, club branding, and `.json` disaster-recovery backups.',
    coreFeatures: [
      {
        title: 'Access Governance, Invites & DEVELOPER Badge',
        description:
          'Generate single-use email-locked invites, shareable onboarding links, inline team code edits (e.g., AFC-1112), approval queues, and clear DEVELOPER / Admin labeling.'
      },
      {
        title: 'Live 5-Role Preview Switcher',
        description:
          'Preview the exact experience seen by Club Admin, Head Coach, Assistant Coach, Team Manager, and restricted Player View (including Session Builder lockout).'
      },
      {
        title: 'DOC Curriculum & 1–9 Rubric Alignment',
        description:
          'Set monthly club curriculum themes, audit team compliance, and keep 1–3, 4–6, and 7–9 evaluation tiers calibrated across every age group.'
      },
      {
        title: 'Separated Club Branding & Personal Profiles',
        description:
          'Upload custom Club Crest images from desktop/mobile without colliding with any coach or player personal profile avatar.'
      },
      {
        title: 'Full Club Backups & Sync Monitoring',
        description:
          'Export/restore complete `.json` club snapshots, verify IndexedDB offline queues, and manage multi-season roster rollovers.'
      },
      {
        title: 'Collapsible Build Version & Feature Log',
        description:
          'Review every delivered milestone across app categories and monitor Player Learning Suite adoption cleanly.'
      }
    ],
    whatItLooksLike: [
      'Scan Calendar, Session Builder, and Game Day to verify DOC curriculum alignment and present-only scrimmage guardrails.',
      'Manage Drills & Videos bulk link imports and tag taxonomy across coaching staffs.',
      'Calibrate 1–9 evaluation tiers, attendance load, and Season Rollovers in Master Roster.',
      'Govern everything in Settings: 5-Role Preview, Onboarding Links, Approval Queue, Team Codes, Branding, Backups, and Version Log.'
    ],
    exampleDisclaimer:
      'Illustrative Example Only — Governance and role-visibility audit checklist across U12 Boys (AFC-1112).',
    exampleTeamLabel: 'U12 Boys (Team Code: AFC-1112)',
    exampleTheme: 'Club-wide role boundary audit & 1–9 rubric calibration check',
    examplePresentPool: ['Jordan M.', 'Liam R.', 'Mateo S.', 'Noah T.', 'Caleb W.', 'Ethan B.', 'Leo G.', 'Owen P.'],
    exampleAbsences: ['Samir K. (excused — school event)', 'Declan H. (unexcused)'],
    exampleTrialNote: 'Maya D. (TRIAL tag — verify coach promotion workflow and ensure Player profile DOB & School capture if added)',
    exampleTimeline: [
      { windowLabel: '0:00–0:15', phaseTitle: 'Warm-Up Alignment', detail: 'Confirm warm-up presets match age group standards and club theme.' },
      { windowLabel: '0:15–0:35', phaseTitle: 'Drill Library Audit', detail: 'Verify coaching cues and inline Vimeo/YouTube links play cleanly.' },
      { windowLabel: '0:35–0:55', phaseTitle: 'Constraint Review', detail: 'Check that game-like drills keep complexity appropriate without overload.' },
      { windowLabel: '0:55–1:15', phaseTitle: 'Present-Only Scrimmage Check', detail: 'Verify scrimmage pools pull strictly from present attendees and TRIAL tags.' }
    ],
    exampleTableTitle: 'Example 1–9 Rubric & Role Visibility Audit',
    exampleTableHeaders: ['Governance Area', 'Example Observation', 'Standard / Scope', 'Admin Verification Step'],
    exampleTableRows: [
      {
        subject: '1–9 Rubric Tiers',
        metricOrStatus: 'Scores 5 & 7 Recorded',
        tierOrScope: '1–3 · 4–6 · 7–9 Calibrated',
        note: 'Confirm coaches interpret Below Standard, Developing, and Exceeding consistently across squads.'
      },
      {
        subject: 'Player View Guardrail',
        metricOrStatus: 'Read-Only Learning Hub',
        tierOrScope: 'Session Builder Hidden',
        note: 'Test Role Preview (Player) to confirm Session Builder tab and authoring routes stay locked out.'
      },
      {
        subject: 'Profile & Onboarding',
        metricOrStatus: 'AFC-1112 Scoped',
        tierOrScope: 'DOB & Player School',
        note: 'Verify invites, DEVELOPER status badge, and .json backup export remain ready for rollout.'
      }
    ],
    checkInQuestions: [
      'Do permissions across Club Admin, Head Coach, Assistant Coach, Team Manager, and Player reflect club policy?',
      'Are 1–9 evaluation tiers clear enough to track multi-season development consistently?',
      'Which onboarding link or backup workflow should leadership test before seasonal launch?'
    ],
    primaryActionLabel: 'Open Governance & Role Preview',
    primaryActionTarget: 'settings',
    stages: [
      {
        id: 'ca-cal-doc',
        tabLabel: 'Calendar',
        stepLabel: 'DOC & Grid',
        pageName: 'Calendar · Club-Wide Schedule & DOC Theme',
        previewTab: 'calendar',
        targetSelectors: ['#calendarDocThemeBanner', '#calendarTeamVisibilityBar', '#calendarGrid'],
        jumpTarget: 'calendar',
        jumpLabel: 'Open Calendar',
        headline: 'Oversee Club Schedules & Monthly DOC Themes',
        summary: 'View every squad on one unified calendar, toggle team color filters, and confirm monthly DOC curriculum alignment.',
        actionPrompt: 'Toggle team visibility pills above the calendar to inspect any squad’s schedule or check active DOC theme banners.',
        bullets: [
          'Surfaces monthly curriculum priorities straight onto every coach’s calendar.',
          'Zero cross-team roster bleed between birth years.'
        ]
      },
      {
        id: 'ca-cal-bulk',
        tabLabel: 'Calendar',
        stepLabel: 'Recurring & Sync',
        pageName: 'Calendar · Bulk Schedule & Feed Sync',
        previewTab: 'calendar',
        targetSelectors: ['#openBulkScheduleModalBtn', '#openCalendarSyncModalBtn', '.cal-view-switcher'],
        headline: 'Bulk Recurring Scheduling & Calendar Sync',
        summary: 'Set seasonal recurring practice cadences or import .ics/CSV schedules for rapid club onboarding.',
        actionPrompt: 'Use Recurring Trainings to stamp out multi-week seasons, or Sync Calendar to merge existing league schedules.',
        bullets: [
          'Supports automated holiday break exclusions.',
          'Works smoothly across Month, Week, and Day views.'
        ]
      },
      {
        id: 'ca-sb-plan',
        tabLabel: 'Session Builder',
        stepLabel: 'AI & Curriculum',
        pageName: 'Session Builder · Templates & DOC Guidance',
        previewTab: 'builder',
        targetSelectors: ['#openAiSynthesizeModalBtn', '#loadStandardTemplateBtn', '#sessionDocThemeBanner'],
        jumpTarget: 'builder',
        jumpLabel: 'Open Builder',
        headline: 'Audit AI Synthesize, Templates & DOC Standards',
        summary: 'Confirm coaches have instant access to AI rubric synthesis, Standard Templates, and monthly DOC tactical cues.',
        actionPrompt: 'Test Standard Template or AI Synthesize to verify drills pull cleanly from club-approved libraries.',
        bullets: [
          'Remember: Role Preview (Player) hides Session Builder completely.',
          'Expand View Sample below for the AFC-1112 curriculum checklist.'
        ],
        variant: 'timeline'
      },
      {
        id: 'ca-sb-clean',
        tabLabel: 'Session Builder',
        stepLabel: 'Attendance & Print',
        pageName: 'Session Builder · Scrimmages & Clean Preview',
        previewTab: 'builder',
        targetSelectors: ['#sessionAttendanceCard', '#toggleCleanPreviewBtn', '#saveSessionBtn'],
        headline: 'Present-Only Scrimmages & Clean Preview',
        summary: 'Verify coaches isolate TRIAL guests cleanly, pull scrimmage pools from present players, and export print-ready sheets.',
        actionPrompt: 'Check Session Attendance rules and click Clean Preview to inspect the distraction-free field/print handout.',
        bullets: [
          'Enforces First Name L. athlete naming across shared plans.',
          'Offline IndexedDB outbox handles multi-device edits safely.'
        ]
      },
      {
        id: 'ca-gd-tactical',
        tabLabel: 'Game Day',
        stepLabel: 'Pitch & Set-Pieces',
        pageName: 'Game Day · Lineups & Set-Piece Lab',
        previewTab: 'gameday',
        targetSelectors: ['#gamePitchContainer', '#gameSetPieceLabCard', '#openLargeGamePitchBtn'],
        jumpTarget: 'gameday',
        jumpLabel: 'Open Game Day',
        headline: 'Tactical Pitch, Opponent Overlays & Set-Piece Lab',
        summary: 'Inspect 1st/2nd half formation boards, enlarged sideline split-screen mode, and custom restart diagrams.',
        actionPrompt: 'Test the tactical Pitch or Set-Piece Lab board to verify formations and zone pins save cleanly with matches.',
        bullets: [
          'Supports 6v6, 7v7, 9v9, and 11v11 club game models.',
          'Keeps bench and substitution logs tied to exact match minutes.'
        ]
      },
      {
        id: 'ca-gd-review',
        tabLabel: 'Game Day',
        stepLabel: 'Availability & Notes',
        pageName: 'Game Day · Pool & Post-Game Loop',
        previewTab: 'gameday',
        targetSelectors: ['#gameRosterTitle', '#postGameNotesInput', '#saveGameBtn'],
        headline: 'Matchday Availability & Post-Game Coaching Loop',
        summary: 'Verify match availability pools stay accurate and post-game takeaways flow forward into next week’s Session Builder.',
        actionPrompt: 'Check Post-Game Notes and Availability cards to confirm coaches capture concrete next-week priorities.',
        bullets: [
          'Match minutes auto-aggregate into player load summaries.',
          'Saves full match snapshots into seasonal archives.'
        ]
      },
      {
        id: 'ca-dr-admin',
        tabLabel: 'Drills',
        stepLabel: 'Import & Add',
        pageName: 'Drills · Admin Bulk Import & Creation',
        previewTab: 'drills',
        targetSelectors: ['#adminBulkImportDrillsBtn', '#adminAddNewDrillBtn', '#drillLibraryHeading'],
        jumpTarget: 'drills',
        jumpLabel: 'Open Drills',
        headline: 'Bulk Import Links & Publish Club Drills',
        summary: 'As Club Admin, bulk-import drill links from sheets or add club-standard drills with tags and progressions.',
        actionPrompt: 'Click Bulk Import Links or + Add New Drill / Video above to expand the club curriculum across all devices.',
        bullets: [
          'Syncs automatically with connected Google Sheets tabs.',
          'Admin add/bulk buttons remain gated exclusively to Club Admin.'
        ]
      },
      {
        id: 'ca-dr-grid',
        tabLabel: 'Drills',
        stepLabel: 'Library Audit',
        pageName: 'Drills · Search, Ranking & Filtering',
        previewTab: 'drills',
        targetSelectors: ['#drillSearchInput', '#drillCategoryFilter', '#drillLibraryGrid'],
        headline: 'Audit Drill Taxonomy, #Tags & Offline Caching',
        summary: 'Review category naming, sub-categories, #tags, and visual cards across the full club drill library.',
        actionPrompt: 'Filter by Category or #Tag below to confirm drills display sharp coaching points and clean visuals.',
        bullets: [
          'Team-code locking prevents unauthorized external viewing.',
          'Dark-mode contrast stays legible across every card.'
        ]
      },
      {
        id: 'ca-vid-library',
        tabLabel: 'Videos',
        stepLabel: 'Video Library',
        pageName: 'Videos · Club Film Governance',
        previewTab: 'videos',
        targetSelectors: ['#videoSearchInput', '#videoCategoryFilter', '#videoLibraryGrid'],
        jumpTarget: 'videos',
        jumpLabel: 'Open Videos',
        headline: 'Verify Inline Film Playback & Category Filters',
        summary: 'Ensure club YouTube/Vimeo instructional film plays inline cleanly for authorized coaches and players.',
        actionPrompt: 'Search or filter any clip below to verify embedded video playback and tag organization.',
        bullets: [
          'Vimeo/YouTube embeds stay locked inside the workspace.',
          'Player role retains curated film access without coaching clutter.'
        ]
      },
      {
        id: 'ca-ros-rubric',
        tabLabel: 'Roster',
        stepLabel: '1–9 Calibration',
        pageName: 'Roster · 1–9 Calibration & 360° IDPs',
        previewTab: 'roster',
        targetSelectors: ['#masterRosterReviewProgressChip', '#masterRosterGrid'],
        jumpTarget: 'roster',
        jumpLabel: 'Audit Roster',
        headline: 'Calibrate 1–9 Rubric Tiers & Player Profiles',
        summary: 'Track evaluation completion across teams, audit 1–3 / 4–6 / 7–9 consistency, and verify First Name L. formatting.',
        actionPrompt: 'Click any player card to confirm DOB, School (player-only), and calibrated 1–9 IDP notes.',
        bullets: [
          'Confirm TRIAL promotions prompt coaches to complete player DOB & School.',
          'Expand View Sample below for the AFC-1112 governance audit table.'
        ],
        variant: 'rubric-table'
      },
      {
        id: 'ca-ros-seasons',
        tabLabel: 'Roster',
        stepLabel: 'Seasons & Load',
        pageName: 'Roster · Archives & Load Summary',
        previewTab: 'roster',
        targetSelectors: ['#openSeasonManagerModalBtn', '#openRosterLoadSummaryBtn'],
        headline: 'Multi-Season Rollover & Squad Load Summaries',
        summary: 'Archive finished seasons cleanly while keeping historical IDPs intact, and review attendance & game load across squads.',
        actionPrompt: 'Click Seasons & Archive or Attendance Summary to audit multi-year records and squad volume.',
        bullets: [
          'No historical evaluation data is lost on seasonal rollover.',
          'Zero cross-team leakage between age-group rosters.'
        ]
      },
      {
        id: 'ca-set-account',
        tabLabel: 'Settings',
        stepLabel: 'Account & Dev',
        pageName: 'Settings · Signed-In Account & DEVELOPER Badge',
        previewTab: 'settings',
        targetSelectors: ['#userPersonalProfileSection', '#settingsRoleBadge', '#saveUserPersonalProfileBtn'],
        jumpTarget: 'settings',
        jumpLabel: 'Open Settings',
        headline: 'Personal Profile vs. Club Branding + DEVELOPER Role',
        summary: 'Manage your personal avatar and DOB independently from Club Crest uploads while carrying Club Admin / DEVELOPER oversight.',
        actionPrompt: 'Update your personal photo or DOB here without altering official club branding assets.',
        bullets: [
          'DEVELOPER badge surfaces cleanly in Live Permissions.',
          'School field stays hidden for staff/admin accounts.'
        ]
      },
      {
        id: 'ca-set-preview',
        tabLabel: 'Settings',
        stepLabel: 'Role Preview',
        pageName: 'Settings · Live 5-Role Preview Switcher',
        previewTab: 'settings',
        targetSelectors: ['#primaryAdminModeCard', '#adminPreviewRolePills', '#adminRolePreviewBanner'],
        headline: 'Switch Between All 5 Roles via Role Preview',
        summary: 'Verify exact permissions and UI layout as Club Admin, Head Coach, Assistant Coach, Team Manager, or Player View.',
        actionPrompt: 'Click Player inside Active View Role (with a team like AFC-1112 checked) to test Session Builder lockout.',
        bullets: [
          'Floating top banner jumps you straight back to Club Admin Mode.',
          'Team scope checkboxes let you simulate single-squad access.'
        ]
      },
      {
        id: 'ca-set-invites',
        tabLabel: 'Settings',
        stepLabel: 'Invites & Queue',
        pageName: 'Settings · Onboarding Links, Approvals & Permissions',
        previewTab: 'settings',
        targetSelectors: ['#shareableOnboardingCard', '#requireAdminApprovalCheckbox', '#livePermissionsTableContainer'],
        headline: 'Shareable Links, Approval Queue & Permissions Table',
        summary: 'Send role-locked group links, approve pending Team Join requests, revoke tokens, and audit every user’s role and DEVELOPER badge.',
        actionPrompt: 'Generate a Shareable Onboarding Link below or check Pending Approvals and Live Permissions.',
        bullets: [
          'Supports single-use email invites and group-chat role links.',
          'Tracks joined accounts cleanly back in Live Permissions.'
        ]
      },
      {
        id: 'ca-set-branding',
        tabLabel: 'Settings',
        stepLabel: 'Teams & Branding',
        pageName: 'Settings · Teams, Codes, Branding & DOC',
        previewTab: 'settings',
        targetSelectors: ['#settingsAccessibleTeamsList', '#docGovernanceSettingsCard'],
        headline: 'Edit Team Codes, Club Branding Crest & DOC Themes',
        summary: 'Update team names and inline Team Codes (AFC-1112), upload your Club Crest directly from desktop/mobile, and set DOC monthly themes.',
        actionPrompt: 'Click any team row to edit its Team Code or color, or upload a custom Club Crest inside DOC & Branding.',
        bullets: [
          'Direct file upload supports desktop and mobile device photos.',
          'Club Crest stays isolated from individual user avatars.'
        ]
      },
      {
        id: 'ca-set-backup',
        tabLabel: 'Settings',
        stepLabel: 'Backups & Log',
        pageName: 'Settings · Backups, Seasons & Version Log',
        previewTab: 'settings',
        targetSelectors: ['#clubBackupRestoreCard', '#exportFullClubBackupBtn', '#appVersionAccordion'],
        headline: 'Full .JSON Backups & Collapsible Feature / Version Log',
        summary: 'Download or restore complete `.json` club backups, manage seasonal rollovers, and inspect the collapsible Feature Grid & Version Log.',
        actionPrompt: 'Download a full club `.json` snapshot before major updates, then expand Feature Grid & Version Log below.',
        bullets: [
          'Shows categorized roadmap progress and build version tags cleanly.',
          'Expand Check-In Questions below before wrapping up governance review.'
        ],
        variant: 'checkin'
      }
    ]
  },

  Player: {
    roleKey: 'Player',
    navLabel: 'Player',
    headline: 'Player — Training Focus, Film & Personal 1–9 Growth',
    subtitle: 'Preview upcoming training sessions, watch assigned film, share reflections, and track your 1–9 progress.',
    badgeText: 'Read-Only Learning View',
    appSummary: SHARED_APP_SUMMARY,
    rolePurpose:
      'For a Player, your workspace is built around clarity and personal growth—not administrative clutter. You see upcoming training focus areas, video clips, team schedules, and your 1–9 development feedback while Session Builder, Game Day, Drills, and Roster stay hidden.',
    coreFeatures: [
      {
        title: 'Read-Only Session Preview & Team Calendar',
        description:
          'Check upcoming practice times, warm-up goals, and session focus areas before stepping onto the pitch.'
      },
      {
        title: 'Player Learning Suite & Self-Reflections',
        description:
          'Mark sessions reviewed, rate daily confidence (1–5), and send quick post-session reflections directly to your coach.'
      },
      {
        title: 'My 1–9 Progress & Personal Goals',
        description:
          'Track ratings across 1–3 (Below Standard), 4–6 (Standard / Developing), and 7–9 (Exceeding Standard) with superpowers and next-level priorities.'
      },
      {
        title: 'Video Film Library',
        description:
          'Watch assigned Technical and Tactical video demonstrations inline so patterns and body shape cues stick faster.'
      },
      {
        title: 'First Name L. Display & Offline Access',
        description:
          'View clean First Name L. teammate formatting and install as a mobile/desktop app window with cached offline access.'
      },
      {
        title: 'Your Personal Player Profile Editor',
        description:
          'Update your own personal avatar photo, Date of Birth, School, and playing bio inside Settings without altering club branding.'
      }
    ],
    whatItLooksLike: [
      'Check the Calendar or tap Open Learning Suite to see what your squad is working on before practice starts (Session Builder stays hidden).',
      'Watch training film demos in Videos so footwork and body-shape cues stick before practice.',
      'Submit a post-session reflection and inspect your 1–9 Progress & Coaching Feedback inside the Learning Suite.',
      'Open Settings -> Signed-In Account anytime to update your personal photo, Date of Birth, and School.'
    ],
    exampleDisclaimer:
      'Illustrative Example Only — Sample player session preview and personal feedback card (Session Builder hidden).',
    exampleTeamLabel: 'Jordan M. — U12 Boys (Team Code: AFC-1112)',
    exampleTheme: 'Playing forward and switching the point under pressure (Read-Only View)',
    examplePresentPool: ['Jordan M.', 'Liam R.', 'Mateo S.', 'Noah T.', 'Caleb W.', 'Ethan B.', 'Leo G.', 'Owen P.'],
    exampleAbsences: ['Personal Player Profile Fields: Date of Birth & School managed in Settings -> Signed-In Account'],
    exampleTrialNote: 'Session Builder and coaching admin tabs remain hidden automatically in Player View.',
    exampleTimeline: [
      { windowLabel: '0:00–0:15', phaseTitle: 'Example Warm-Up Focus', detail: 'Ball mastery and rondo — scan early and receive on the half-turn.' },
      { windowLabel: '0:15–0:35', phaseTitle: 'Example Technical / Tactical', detail: 'Channel-switch drill — focus on clean first touch and spotting open space.' },
      { windowLabel: '0:35–0:55', phaseTitle: 'Example Game-Like Activity', detail: 'Four-goal game — support angles and quick switches across pressure.' },
      { windowLabel: '0:55–1:15', phaseTitle: 'Example Scrimmage', detail: 'Apply your personal focus habits at match tempo with teammates.' }
    ],
    exampleTableTitle: 'Example Personal Development & 1–9 Feedback Card',
    exampleTableHeaders: ['Focus Area', 'Example Rating', 'Tier Bracket', 'Action Step for Next Practice'],
    exampleTableRows: [
      {
        subject: 'Receiving & First Touch',
        metricOrStatus: '7 / 9',
        tierOrScope: 'Exceeding Standard (7–9)',
        note: 'Keep setting an open body shape early under immediate pressure.'
      },
      {
        subject: 'Scanning & Switching Play',
        metricOrStatus: '6 / 9',
        tierOrScope: 'Standard / Developing (4–6)',
        note: 'Look for the far-side switch one pass earlier when lanes open up.'
      }
    ],
    checkInQuestions: [
      'Are your upcoming session goals and personal development priorities easy to read before practice?',
      'Do the 1–9 ratings and coaching notes give you clear steps to focus on next session?',
      'Have you updated your personal photo, Date of Birth, and School in Settings -> Signed-In Account?'
    ],
    primaryActionLabel: 'Open Learning Suite',
    primaryActionTarget: 'learning-suite',
    stages: [
      {
        id: 'pl-cal-schedule',
        tabLabel: 'Calendar',
        stepLabel: 'Team Schedule',
        pageName: 'Calendar · Practice & Game Schedule',
        previewTab: 'calendar',
        targetSelectors: ['#calendarNextUpBanner', '#calendarGrid', '.cal-view-switcher'],
        jumpTarget: 'calendar',
        jumpLabel: 'Check Schedule',
        headline: 'Check Training Times, Matches & Focus Topics',
        summary: 'See when your squad (like AFC-1112) trains or plays next. Only Calendar, Videos, and Settings appear—Session Builder stays locked out.',
        actionPrompt: 'Check the Next-Up banner above or click any practice on the calendar to preview your team’s topic before arrival.',
        bullets: [
          'Session Builder and coaching admin tabs remain hidden automatically.',
          'Cached offline in IndexedDB so times load even at the fields.'
        ]
      },
      {
        id: 'pl-cal-suite',
        tabLabel: 'Calendar',
        stepLabel: 'Learning Suite',
        pageName: 'Calendar · Player Learning Suite',
        previewTab: 'calendar',
        targetSelectors: ['#openPlayerLearningSuiteBtn', '#calendarNextUpBanner'],
        jumpTarget: 'learning-suite',
        jumpLabel: 'Open Learning Suite',
        headline: 'Preview Session Plans & Mark Reviewed',
        summary: 'Open your read-only Learning Suite anytime to study practice themes, warm-up goals, and assigned skills ahead of training.',
        actionPrompt: 'Click Open Learning Suite above to view today’s training plan in read-only mode and mark it reviewed for your coach.',
        bullets: [
          'Keeps teammate references clean in First Name L. format (e.g. Jordan M.).',
          'Expand View Sample below to see how a 75-minute training flows.'
        ],
        variant: 'timeline'
      },
      {
        id: 'pl-cal-growth',
        tabLabel: 'Calendar',
        stepLabel: '1–9 Growth',
        pageName: 'Calendar · My 1–9 Progress & Reflections',
        previewTab: 'calendar',
        targetSelectors: ['#openPlayerLearningSuiteBtn', '#tab-calendar .card'],
        jumpTarget: 'learning-suite',
        jumpLabel: 'My 1–9 Progress',
        headline: 'Track 1–9 Tiers & Send Post-Session Reflections',
        summary: 'Review your 1–3 Below Standard, 4–6 Standard / Developing, and 7–9 Exceeding Standard ratings alongside coach focus notes.',
        actionPrompt: 'After training, open Learning Suite to rate your daily confidence (1–5) and send a quick reflection note to your coach.',
        bullets: [
          'Tap View Sample below to preview a personal 1–9 feedback card.',
          'Reflections sync straight into your 360° player history.'
        ],
        variant: 'rubric-table'
      },
      {
        id: 'pl-vid-film',
        tabLabel: 'Videos',
        stepLabel: 'Video Film',
        pageName: 'Videos · Inline Training Clips',
        previewTab: 'videos',
        targetSelectors: ['#videoSearchInput', '#videoCategoryFilter', '#videoLibraryGrid'],
        jumpTarget: 'videos',
        jumpLabel: 'Watch Film',
        headline: 'Watch Assigned Technical & Tactical Film',
        summary: 'Study coach-shared video demonstrations directly inside the app so body shape, first touch, and scanning cues click faster.',
        actionPrompt: 'Use Search or Category filters below to pick a skill clip and review key coaching cues before practice.',
        bullets: [
          'Plays smoothly inside the app without outside distractions.',
          'Matches the skills and vocabulary your coach uses on the field.'
        ]
      },
      {
        id: 'pl-set-profile',
        tabLabel: 'Settings',
        stepLabel: 'Player Profile',
        pageName: 'Settings · Signed-In Player Account',
        previewTab: 'settings',
        targetSelectors: ['#userPersonalProfileSection', '#userProfileSchoolWrap', '#saveUserPersonalProfileBtn'],
        jumpTarget: 'settings',
        jumpLabel: 'Edit Profile',
        headline: 'Update Personal Photo, Date of Birth & School',
        summary: 'Keep your personal player avatar, Date of Birth, School, and bio current—completely separate from Club Branding crests.',
        actionPrompt: 'Upload your profile photo, enter your Date of Birth and School below, and tap Save Profile.',
        bullets: [
          'Validated DOB & School sync cleanly to your squad’s Master Roster.',
          'Only Player accounts track School in Signed-In Account.'
        ]
      },
      {
        id: 'pl-set-prefs',
        tabLabel: 'Settings',
        stepLabel: 'Teams & Theme',
        pageName: 'Settings · Team Access, Theme & Alerts',
        previewTab: 'settings',
        targetSelectors: ['#settingsAccessibleTeamsList', '#settingsAppearanceAndAlertsRow'],
        headline: 'Check Team Codes, Appearance & Practice Alerts',
        summary: 'Verify your connected team (such as AFC-1112), pick Light / Dark / System mode, and keep schedule reminders active.',
        actionPrompt: 'Check your theme and alert settings here, then tap Finish to launch your Player Learning Suite.',
        bullets: [
          'Expand Check-In Questions below for a quick readiness check.',
          'Reopen this walkthrough anytime from Settings.'
        ],
        variant: 'checkin'
      }
    ]
  }
};

export function resolveRoleOnboardingKey(rawRole: unknown): RoleOnboardingKey {
  const clean = String(rawRole || '').trim().toLowerCase();
  if (clean === 'head coach') return 'Head Coach';
  if (clean === 'assistant coach') return 'Assistant Coach';
  if (clean === 'team manager') return 'Team Manager';
  if (clean === 'club admin' || clean === 'director' || clean === 'developer') return 'Club Admin';
  if (clean === 'player') return 'Player';
  return 'Assistant Coach';
}

export function getRoleOnboardingGuide(rawRole: unknown): RoleOnboardingGuide {
  return ROLE_ONBOARDING_GUIDES[resolveRoleOnboardingKey(rawRole)];
}
