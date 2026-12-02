// Launch Playwright's Chromium. The machine has an older cached browser build than
// this Playwright release expects, so fall back to it by path.
import { chromium } from 'playwright';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';

export async function launch() {
  try { return await chromium.launch(); } catch {
    const dir = `${homedir()}/.cache/ms-playwright`;
    const hit = existsSync(dir) && readdirSync(dir).find((d) => /^chromium-\d+$/.test(d));
    if (!hit && existsSync('/opt/pw-browsers/chromium')) return chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }); // cloud containers
    if (!hit) throw new Error('no Chromium found for Playwright');
    return chromium.launch({ executablePath: `${dir}/${hit}/chrome-linux64/chrome` });
  }
}
