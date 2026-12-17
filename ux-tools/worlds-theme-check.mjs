#!/usr/bin/env node
/**
 * One-off UX verification script for lucos_worlds#7 (fantasy theme).
 *
 * Registers a local test user (AUTH_METHOD=standard, only used in the local
 * docker-compose.override.yml for this session — production uses OIDC),
 * creates a book/chapter/page with representative content, and screenshots
 * key views at both desktop and mobile (320px) widths.
 */
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const baseUrl = process.argv[2] || 'http://localhost:8040';
const outDir = process.argv[3] || '/tmp/worlds-ux';
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

async function shot(name, opts = {}) {
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true, ...opts });
  console.log(`Screenshot: ${outDir}/${name}.png`);
}

// Log in as the admin user created via `artisan bookstack:create-admin`.
await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await shot('01-login');
await page.fill('input[name="email"]', 'test@example.com');
await page.fill('input[name="password"]', 'testpassword123');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'networkidle' }).catch(() => {}),
  page.click('#login-form button, form[action*="/login"] button'),
]);

await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
await shot('02-dashboard');

// Create a book (form is scoped by action= to avoid matching the header
// global-search form, which also has a submit button on this page).
await page.goto(`${baseUrl}/create-book`, { waitUntil: 'networkidle' });
await page.fill('form[action*="/books"] input[name="name"]', 'The Shattered Coast');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'networkidle' }),
  page.click('form[action*="/books"] button[type="submit"]'),
]);
const bookUrl = page.url();
await shot('03-book');

// Create a page directly in the book
await page.goto(`${bookUrl}/create-page`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await shot('04-page-editor');

await page.fill('input[name="name"]#name', 'Captain Isolde Vane');

// Body content lives inside the TinyMCE iframe.
const editorFrame = page.frameLocator('iframe.tox-edit-area__iframe').first();
try {
  await editorFrame.locator('body').click({ timeout: 5000 });
  await page.keyboard.type('Captain Isolde Vane is the self-styled monarch of the Shattered Coast, a title she has held since drowning her predecessor in a barrel of his own rum.');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+Alt+2'); // Heading 2, if the shortcut is wired up
  await page.keyboard.type('Background');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Born to a lighthouse-keeper on the outer shoals, Isolde learned to read storms before she learned to read words. She still cannot read words very well.');
} catch (err) {
  console.error('Could not fill rich editor:', err.message);
}
await shot('05-page-editor-filled');

await Promise.all([
  page.waitForNavigation({ waitUntil: 'networkidle' }).catch(() => {}),
  page.click('button:has-text("Save Page")'),
]);
await page.waitForTimeout(1000);
await shot('06-page-view');

// Mobile viewport of the same page
await page.setViewportSize({ width: 320, height: 720 });
await page.reload({ waitUntil: 'networkidle' });
await shot('07-page-view-mobile');

await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
await shot('08-dashboard-final');

await browser.close();
