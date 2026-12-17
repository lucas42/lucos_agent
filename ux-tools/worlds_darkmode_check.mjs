import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const outputDir = '/tmp/worlds-darkmode-ux';
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

// Log in via BookStack standard auth (dev seeded admin)
await page.goto('http://localhost:8040/login', { waitUntil: 'networkidle' });
await page.fill('#email', 'admin@admin.com');
await page.fill('#password', 'password');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(e => console.log('nav wait:', e.message)),
  page.click('#login-form button.button'),
]);
await page.waitForLoadState('networkidle').catch(e => console.log('idle wait:', e.message));

console.log('After login, URL:', page.url());
await page.screenshot({ path: `${outputDir}/01_light_home.png`, fullPage: true });

// Find and click the dark-mode toggle. BookStack usually exposes a
// [data-shortcut] or link with class "text-link" / icon in header dropdown,
// or a direct button. Try common selectors.
const toggleSelectors = [
  'a[href="#"][onclick*="dark"]',
  '[data-dark-mode-toggle]',
  '.dark-mode-toggle',
  'a:has-text("Dark Mode")',
  'button:has-text("Dark Mode")',
];

let clicked = false;
for (const sel of toggleSelectors) {
  const el = page.locator(sel).first();
  if (await el.count() > 0) {
    console.log('Found toggle via selector:', sel, 'visible:', await el.isVisible());
    if (await el.isVisible()) {
      await el.click();
      clicked = true;
      break;
    } else {
      // try clicking via JS dispatch to trigger BookStack's listener directly
      await el.evaluate(node => node.click());
      clicked = true;
      break;
    }
  }
}

if (!clicked) {
  // Dump header HTML for inspection
  const headerHtml = await page.locator('header, .header, #header').first().innerHTML().catch(() => 'NO HEADER FOUND');
  console.log('--- HEADER HTML ---');
  console.log(headerHtml.slice(0, 3000));
}

await page.waitForTimeout(500);
const htmlClass = await page.evaluate(() => document.documentElement.className);
console.log('html class after toggle attempt:', htmlClass);

await page.screenshot({ path: `${outputDir}/02_after_toggle_attempt.png`, fullPage: true });

// Create a quick book + page so we can see the content-wrap.card reading
// surface (parchment texture, heading rule, link underline) in dark mode.
await page.goto('http://localhost:8040/create-book', { waitUntil: 'networkidle' });
await page.fill('#name', 'UX Test Book');
await page.locator('form[action$="/books"] button[type="submit"]').first().click();
await page.waitForLoadState('networkidle');
console.log('after create book, url:', page.url());

// From the book page, create a new page in it.
const newPageLink = page.locator('a:has-text("New Page")').first();
if (await newPageLink.count() > 0) {
  await newPageLink.click();
  await page.waitForLoadState('networkidle');
  console.log('after New Page click, url:', page.url());
  await page.fill('#name', 'UX Test Page');
  // Add a link into the body so we can check the in-content link underline too.
  const editorFrame = page.frameLocator('iframe.mce-content-body, iframe[id*="ifr"]').first();
  await page.locator('.wysiwyg-input, [contenteditable="true"]').first().click({ timeout: 5000 }).catch(() => {});
  await page.keyboard.type('Some body text with a link.').catch(() => {});
  // Try to save via the save button
  const saveBtn = page.locator('#save-continue, button:has-text("Save Page")').first();
  if (await saveBtn.count() > 0) {
    await saveBtn.click();
    await page.waitForLoadState('networkidle').catch(() => {});
  }
  console.log('after save, url:', page.url());
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${outputDir}/03_page_dark.png`, fullPage: true });
} else {
  console.log('No "New Page" link found on book page');
}

await browser.close();
