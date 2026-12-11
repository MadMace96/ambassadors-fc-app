import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DEFAULT_MAX_LOC = 500;

// Ratcheting legacy ceilings: oversized files cannot grow past their recorded LOC.
// Whenever a file is decomposed below 500 LOC, remove its entry here.
const LEGACY_MAX_LOC_CEILINGS = {
  'server/driveMediaRoute.ts': 529,
  'src/core/appLifecycle.ts': 525,
  'src/core/cloudClubSync.ts': 839,
  'src/core/engagementTracking.ts': 524,
  'src/core/offlineSync.ts': 854,
  'src/core/runtime/calendarAndGameRuntime.ts': 624,
  'src/core/runtime/mediaAndBuilderRuntime.ts': 873,
  'src/core/runtime/rosterAndGovernanceRuntime.ts': 1458,
  'src/features/auth/authDomHandlers.ts': 673,
  'src/features/auth/permissions.ts': 593,
  'src/features/auth/roleOnboardingData.ts': 1675,
  'src/features/auth/roleOnboardingModal.ts': 894,
  'src/features/auth/sessionAccess.ts': 739,
  'src/features/calendar/calendarView.ts': 835,
  'src/features/drills/drillEditorModal.ts': 1036,
  'src/features/drills/libraryView.ts': 710,
  'src/features/gameday/gamedayDomHandlers.ts': 601,
  'src/features/gameday/matchStatTagger.ts': 541,
  'src/features/gameday/pitchRenderer.ts': 680,
  'src/features/governance/settingsPermissionsTable.ts': 542,
  'src/features/governance/settingsView.ts': 607,
  'src/features/roster/playerEvalPrint.ts': 802,
  'src/features/roster/playerLearningSuite.ts': 863,
  'src/features/roster/rosterDomHandlers.ts': 571,
  'src/features/session-builder/builderDomHandlers.ts': 668,
  'src/features/session-builder/bulletEditor.ts': 924,
  'src/features/session-builder/largeFieldModal.ts': 1338,
  'src/features/session-builder/partsEditor.ts': 1644,
  'src/features/session-builder/pickerModals.ts': 760,
  'src/features/session-builder/teamTalkPanel.ts': 538,
  'src/features/videos/vimeoController.ts': 829,
  'src/main.ts': 519,
  'src/shared/utils/calendarParsers.ts': 531,
  'src/shared/utils/evaluation.ts': 983,
  'src/shared/utils/media.ts': 799,
  'src/styles/base.css': 563,
  'src/styles/calendar-pitch.css': 621,
  'src/styles/modals-eval.css': 1372,
  'src/styles/scrimmage.css': 868,
  'src/styles/session-builder.css': 877,
  'src/styles/theme.css': 1538
};

function walkFiles(dirRel, extRe, out = []) {
  const abs = path.join(ROOT, dirRel);
  if (!fs.existsSync(abs)) return out;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const childRel = path.posix.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      walkFiles(childRel, extRe, out);
    } else if (extRe.test(entry.name)) {
      out.push(childRel);
    }
  }
  return out;
}

const errors = [];
const warnings = [];

// 1. Verify barrel exports in every src/features/* folder
const featuresRoot = path.join(ROOT, 'src/features');
if (fs.existsSync(featuresRoot)) {
  for (const entry of fs.readdirSync(featuresRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const barrel = path.join(featuresRoot, entry.name, 'index.ts');
    if (!fs.existsSync(barrel)) {
      errors.push(`Missing barrel export: src/features/${entry.name}/index.ts`);
    }
  }
}

// 2. Ensure dead React starter template files stay deleted
for (const deadFile of ['src/App.tsx', 'src/main.tsx', 'src/index.css']) {
  if (fs.existsSync(path.join(ROOT, deadFile))) {
    errors.push(`Unused starter template file present: ${deadFile}`);
  }
}

// 3. Ensure head scripts do not synchronously block boot on external CDNs
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const headSection = (indexHtml.split('</head>')[0] || '');
if (/src=["']https:\/\/www\.gstatic\.com\/firebasejs/i.test(headSection)) {
  errors.push('Blocking Firebase CDN <script> found in index.html <head>. Load via src/core/firebaseClient.ts background loader.');
}

// 4. Check file sizes and forbidden client patterns
const codeFiles = [...walkFiles('src', /\.(ts|css)$/), ...walkFiles('server', /\.ts$/)];
for (const relPath of codeFiles) {
  const raw = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const loc = raw.split('\n').length;
  const ceiling = LEGACY_MAX_LOC_CEILINGS[relPath] ?? DEFAULT_MAX_LOC;

  if (loc > ceiling) {
    errors.push(
      `${relPath} has ${loc} LOC (ceiling: ${ceiling}). Split new logic into a smaller slice (target 150-300 LOC) rather than growing this file.`
    );
  } else if (loc > 300 && !(relPath in LEGACY_MAX_LOC_CEILINGS)) {
    warnings.push(`${relPath} is ${loc} LOC (above 300 LOC soft target).`);
  }

  if (relPath.startsWith('src/') && relPath.endsWith('.ts')) {
    if (/\bwindow\.(alert|confirm|open)\s*\(/.test(raw)) {
      errors.push(`${relPath} uses forbidden native dialog/popup (window.alert/confirm/open).`);
    }
    if (/@google\/genai/.test(raw)) {
      errors.push(`${relPath} imports @google/genai on client. Keep Gemini strictly server-side.`);
    }
  }
}

// 5. Ensure auth barrel doesn't re-export heavy lazy onboarding data
const authBarrel = fs.readFileSync(path.join(ROOT, 'src/features/auth/index.ts'), 'utf8');
if (/roleOnboardingData/.test(authBarrel)) {
  errors.push('src/features/auth/index.ts eagerly exports roleOnboardingData.ts. Keep onboarding copy lazy-loaded.');
}

if (warnings.length > 0) {
  console.warn('[check:arch] Soft warnings:\n' + warnings.map(w => '  - ' + w).join('\n'));
}

if (errors.length > 0) {
  console.error('[check:arch] FAILED:\n' + errors.map(e => '  x ' + e).join('\n'));
  process.exit(1);
}

console.log(`[check:arch] OK (${codeFiles.length} modules verified against modular size & safety guardrails).`);
