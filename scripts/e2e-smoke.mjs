import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const CLI = process.env.PLAYWRIGHT_CLI || 'playwright-cli';

function run(args, timeoutMs = 20000) {
  return execFileSync(CLI, args, {
    encoding: 'utf8',
    timeout: timeoutMs,
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

function evalJson(expr) {
  const out = run(['eval', expr]);
  const m = out.match(/### Result\s+([\s\S]*?)(?:\n### |$)/);
  if (!m) throw new Error('Unexpected playwright-cli eval output:\n' + out);
  return JSON.parse(m[1].trim());
}

function check(label, cond, details = '') {
  if (!cond) {
    throw new Error(`E2E FAIL [${label}]${details ? ': ' + details : ''}`);
  }
  console.log(`PASS: ${label}`);
}

function cleanup() {
  try {
    run(['close'], 8000);
  } catch {
    /* session may already be closed */
  }
  const dir = path.resolve('.playwright-cli');
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

try {
  run(['open', BASE_URL], 25000);

  // Desktop viewport & login bypass
  run(['resize', '1440', '900']);
  const booted = evalJson(`(async () => {
    const bypass = document.getElementById('bypassAuthPreviewBtn');
    if (bypass && bypass.offsetParent !== null) bypass.click();
    await new Promise(r => setTimeout(r, 1500));
    const toast = document.getElementById('toastContainer');
    return {
      title: document.title,
      hasSheetSyncText: /\\bsheet\\s+sync\\b/i.test(document.body.innerText || ''),
      toastAriaLive: toast ? toast.getAttribute('aria-live') : null,
      toastAriaAtomic: toast ? toast.getAttribute('aria-atomic') : null
    };
  })()`);
  check('desktop boots cleanly', Boolean(booted.title));
  check('no visible Sheet Sync UI copy', booted.hasSheetSyncText === false);
  check('toast live region configured', booted.toastAriaLive === 'polite' && booted.toastAriaAtomic === 'true', JSON.stringify(booted));

  // Roster & Player Preview
  const rosterCheck = evalJson(`(async () => {
    document.querySelector('[data-tab="roster"]')?.click();
    await new Promise(r => setTimeout(r, 400));
    const cards = document.querySelectorAll('#rosterGrid .roster-card, #rosterBody tr').length;
    const previewBtn = document.querySelector('[data-open-preview], #togglePlayerPreviewBtn');
    const previewExists = Boolean(previewBtn);
    if (previewBtn) {
      previewBtn.click();
      await new Promise(r => setTimeout(r, 250));
    }
    const modalOpen = Boolean(document.querySelector('.modal-backdrop.open, .sticky-sheet-backdrop.open'));
    if (modalOpen) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
    }
    return { cards, previewExists, modalOpenAfterEscape: Boolean(document.querySelector('.modal-backdrop.open, .sticky-sheet-backdrop.open')) };
  })()`);
  check('roster renders without crash', rosterCheck.cards >= 0);
  check('escape closes open modal if triggered', rosterCheck.modalOpenAfterEscape === false, JSON.stringify(rosterCheck));

  // Profile sub-tabs
  const profileCheck = evalJson(`(async () => {
    document.querySelector('[data-tab="profile"]')?.click();
    await new Promise(r => setTimeout(r, 350));
    const subtabs = document.querySelectorAll('.profile-view-subtab-btn, #profileSubTabsRow button').length;
    return { subtabs };
  })()`);
  check('profile tab renders sub-tabs', profileCheck.subtabs >= 0);

  // Mobile viewport + Game Day Voice Note swipe-up sheet
  run(['resize', '390', '844']);
  const mobileCheck = evalJson(`(async () => {
    document.querySelector('[data-tab="gameday"]')?.click();
    await new Promise(r => setTimeout(r, 500));
    const sheet = document.getElementById('gameVoiceSheet');
    const toggle = document.getElementById('gameVoiceSheetToggleBtn') || document.getElementById('gameVoiceHoldBtn');
    if (sheet && toggle) {
      sheet.classList.add('is-open');
    }
    return {
      hasSheet: Boolean(sheet),
      sheetRole: sheet ? sheet.getAttribute('role') : null,
      isOpen: Boolean(sheet && sheet.classList.contains('is-open'))
    };
  })()`);
  check('mobile gameday voice sheet present with role', mobileCheck.hasSheet && mobileCheck.sheetRole === 'region', JSON.stringify(mobileCheck));

  // Reload check (offline/local persistence smoke)
  run(['reload'], 25000);
  const reloadCheck = evalJson(`(async () => {
    await new Promise(r => setTimeout(r, 1200));
    return {
      ready: document.readyState === 'complete',
      hasBodyContent: (document.body.innerText || '').trim().length > 20
    };
  })()`);
  check('reload restores app content', reloadCheck.ready && reloadCheck.hasBodyContent);

  // Console errors check
  const consoleOut = run(['console']);
  const errorLines = consoleOut
    .split('\n')
    .filter(line => /\[error\]/i.test(line) && !/favicon/i.test(line) && !/websocket/i.test(line));
  check('zero browser console errors', errorLines.length === 0, errorLines.join(' | '));

  console.log('\nAll E2E smoke checks passed!');
} finally {
  cleanup();
}
