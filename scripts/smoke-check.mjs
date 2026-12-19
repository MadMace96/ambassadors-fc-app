import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];

const assert = (cond, msg) => {
  if (!cond) errors.push(msg);
};

const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

// 1. Version parity across constants.ts and package.json
const constantsRaw = read('src/shared/constants.ts');
const pkg = JSON.parse(read('package.json'));
const verMatch = constantsRaw.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
assert(Boolean(verMatch), 'Missing APP_VERSION in src/shared/constants.ts');
if (verMatch) {
  assert(verMatch[1] === pkg.version, `Version mismatch: constants.ts=${verMatch[1]} vs package.json=${pkg.version}`);
}

// 2. Required server routes registered
const serverRaw = read('server.ts');
for (const route of [
  'registerAiSynthesisRoutes',
  'registerBulkImportRoutes',
  'registerPushRoutes',
  'registerCalendarProxyRoutes',
  'registerDriveMediaRoutes'
]) {
  assert(serverRaw.includes(route), `server.ts is missing ${route}`);
}

// 3. Key feature markers present
assert(constantsRaw.includes('Foul Committed') && constantsRaw.includes('Foul Won'), 'Stat categories missing fouls');
assert(fs.existsSync(path.join(root, 'src/features/gameday/playerNameMatcher.ts')), 'Missing playerNameMatcher.ts');
assert(fs.existsSync(path.join(root, 'src/features/gameday/offlineAudioCapture.ts')), 'Missing offlineAudioCapture.ts');
assert(fs.existsSync(path.join(root, 'src/features/calendar/staffIcsExport.ts')), 'Missing staffIcsExport.ts');

// 4. Cleanliness: no leftover screenshots in public/assets/aistudio
const aiAssetsDir = path.join(root, 'public/assets/aistudio');
if (fs.existsSync(aiAssetsDir)) {
  const leftovers = fs.readdirSync(aiAssetsDir).filter(f => !f.startsWith('.'));
  assert(leftovers.length === 0, `Found ${leftovers.length} leftover asset files in public/assets/aistudio/`);
}

if (errors.length > 0) {
  console.error('[smoke-check] FAILED:\n' + errors.map(e => ' - ' + e).join('\n'));
  process.exit(1);
}

console.log(`[smoke-check] OK (v${pkg.version}: routes, fouls, voice fallback, ICS export, asset hygiene verified).`);
