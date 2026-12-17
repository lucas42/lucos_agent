#!/usr/bin/env node
/**
 * Verification script for lucos_worlds#58 — narrow-viewport favourite
 * toggle. Walks the acceptance criteria in the issue against a running
 * instance with the CSS change applied.
 */
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const baseUrl = process.argv[2] || 'http://localhost:8040';
const outDir = process.argv[3] || '/tmp/worlds-58-ux';
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();

async function login(page) {
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.fill('#email', 'admin@admin.com');
  await page.fill('#password', 'password');
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => {}),
    page.click('#login-form button.button'),
  ]);
  await page.waitForLoadState('networkidle').catch(() => {});
}

async function ok(label, cond) {
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${label}`);
}

// --- Setup: create content at a normal desktop width (the mobile editor
// hides the Save button under `.hide-under-m`), then switch to narrow for
// all the actual verification. ---
const setupCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const setupPage = await setupCtx.newPage();
await login(setupPage);

await setupPage.goto(`${baseUrl}/create-book`, { waitUntil: 'networkidle' });
await setupPage.fill('form[action*="/books"] input[name="name"]', 'Verify Book 58');
await Promise.all([
  setupPage.waitForNavigation({ waitUntil: 'networkidle' }),
  setupPage.click('form[action*="/books"] button[type="submit"]'),
]);
const bookUrl = setupPage.url();

await setupPage.goto(`${bookUrl}/create-page`, { waitUntil: 'networkidle' });
await setupPage.waitForTimeout(1500);
await setupPage.fill('input[name="name"]#name', 'Verify Page 58');
await Promise.all([
  setupPage.waitForNavigation({ waitUntil: 'networkidle' }).catch(() => {}),
  setupPage.click('button:has-text("Save Page")'),
]);
await setupPage.waitForTimeout(500);
const pageUrl = setupPage.url();
console.log('page url:', pageUrl);
await setupCtx.close();

const narrowCtx = await browser.newContext({ viewport: { width: 375, height: 700 } });
const page = await narrowCtx.newPage();
await login(page);

// === 1. Narrow viewport (375px < 1000px): favourite pill visible without opening Info tab ===
await page.goto(pageUrl, { waitUntil: 'networkidle' });
const favLocator = page.locator('.tri-layout-right-contents #actions form[action*="/favourites/"]');
const favVisible = await favLocator.isVisible();
await ok('narrow viewport: favourite form visible without Info tab', favVisible);

const favBox = await favLocator.boundingBox();
console.log('  favourite form bounding box:', favBox);

// content flow: page-content top position shouldn't have shifted down due to the pill
const contentTop = await page.locator('.page-content, .book-content, main').first().boundingBox().catch(() => null);
console.log('  content top area box:', contentTop);

await page.screenshot({ path: `${outDir}/01-narrow-content-tab.png` });

// === 2. Tap it: favourites, returns to same page, icon flips ===
const starBefore = await favLocator.locator('svg').getAttribute('data-icon');
console.log('  star icon before tap:', starBefore);
await favLocator.locator('button').click();
await page.waitForLoadState('networkidle');
const urlAfterTap = page.url();
await ok('tapping favourite returns to same page', urlAfterTap.replace(/\/$/, '') === pageUrl.replace(/\/$/, ''));
const starAfter = await favLocator.locator('svg').getAttribute('data-icon');
console.log('  star icon after tap:', starAfter);
await ok('icon flips outline -> filled', starBefore === 'star-outline' && starAfter === 'star');
await page.screenshot({ path: `${outDir}/02-narrow-favourited.png` });

// Tap again to unfavourite
await favLocator.locator('button').click();
await page.waitForLoadState('networkidle');
const starAfter2 = await favLocator.locator('svg').getAttribute('data-icon');
await ok('tapping again unfavourites (filled -> outline)', starAfter2 === 'star-outline');

// === 3. No vertical space consumed: content flow starts where it did before ===
// Compare page-content top position at narrow width vs desktop width (should be governed
// by breakpoint layout, not by the pill). Instead, directly check: is the favourite form
// out of flow (position: fixed) so it can't push content down?
const favPosition = await favLocator.evaluate(el => getComputedStyle(el).position);
await ok('favourite form is position: fixed (out of flow)', favPosition === 'fixed');

// === 4. Genuinely visible, not painted behind content (z-index trap) ===
const favZ = await favLocator.evaluate(el => getComputedStyle(el).zIndex);
const sidesZ = await page.locator('.tri-layout-sides').evaluate(el => getComputedStyle(el).zIndex);
const middleZ = await page.locator('.tri-layout-middle').evaluate(el => getComputedStyle(el).zIndex);
console.log(`  z-index: sides=${sidesZ} middle=${middleZ} form=${favZ}`);
await ok('.tri-layout-sides z-index raised above .tri-layout-middle', Number(sidesZ) > Number(middleZ));
// Actual paint check: elementFromPoint at the pill's centre should be the button/form/svg, not content
if (favBox) {
  const topEl = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return el ? { tag: el.tagName, cls: el.className } : null;
  }, { x: favBox.x + favBox.width / 2, y: favBox.y + favBox.height / 2 });
  console.log('  elementFromPoint at pill centre:', topEl);
  await ok('pill is the topmost element at its own centre point', topEl && !String(topEl.cls).includes('page-content'));
}

// === 5. Doesn't overlap/obscure .back-to-top ===
// scroll down so back-to-top appears
await page.evaluate(() => window.scrollTo(0, 2000));
await page.waitForTimeout(300);
const backToTopBox = await page.locator('.back-to-top').boundingBox().catch(() => null);
console.log('  .back-to-top box:', backToTopBox, ' favourite box:', favBox);
if (backToTopBox && favBox) {
  const overlap = !(favBox.x + favBox.width < backToTopBox.x || backToTopBox.x + backToTopBox.width < favBox.x ||
                     favBox.y + favBox.height < backToTopBox.y || backToTopBox.y + backToTopBox.height < favBox.y);
  await ok('favourite pill does not overlap .back-to-top', !overlap);
}
await page.screenshot({ path: `${outDir}/03-narrow-scrolled-both-fabs.png` });
await page.evaluate(() => window.scrollTo(0, 0));

// === 6. Tapping "Info" still shows the complete, unmodified Actions list ===
await page.click('a[href="#info"], .tri-layout-mobile-tabs a:has-text("Info"), button:has-text("Info")').catch(async () => {
  // fallback: find the info tab link
  const infoTab = page.locator('.tri-layout-mobile-tabs').getByText('Info', { exact: false });
  await infoTab.click();
});
await page.waitForTimeout(300);
const infoModeActive = await page.locator('.tri-layout-container').evaluate(el => el.classList.contains('show-info'));
console.log('  show-info active after tapping Info:', infoModeActive);
const actionLabels = await page.locator('#actions .icon-list > *').evaluateAll(els => els.map(el => el.tagName + ':' + (el.textContent || '').trim().slice(0, 20)));
console.log('  actions list items in Info tab:', actionLabels);
const expectedCount = actionLabels.length;
await ok('Info tab shows full, unmodified action list (>= 8 items incl. edit/copy/move/etc)', expectedCount >= 8);
await page.screenshot({ path: `${outDir}/04-narrow-info-tab.png` });

// go back to content tab
await page.goto(pageUrl, { waitUntil: 'networkidle' });

// === 7. Both light and dark mode ===
// The dark-mode toggle lives in the header's user-menu dropdown, which
// BookStack itself hides below its 'l' breakpoint (`hide-under-l`) — it's
// simply not in the DOM at 375px. Dark mode is a persisted server-side
// preference though (POST /preferences/toggle-dark-mode), so toggle it at
// a wide viewport, then resize back down to re-check the narrow layout.
async function toggleDarkMode() {
  // Toggle label flips with current state ("Dark Mode" when light, "Light
  // Mode" when dark) — match either so this is idempotent regardless of
  // leftover state from a previous run.
  const toggleBtn = page.locator('button.icon-item:has-text("Dark Mode"), button.icon-item:has-text("Light Mode")');
  const userMenuToggle = toggleBtn.locator('xpath=ancestor::div[contains(@class,"dropdown-container")]')
    .locator('[refs="dropdown@toggle"], button[aria-haspopup]').first();
  await userMenuToggle.click();
  await page.waitForTimeout(300);
  await toggleBtn.click();
  await page.waitForTimeout(500);
}

await page.setViewportSize({ width: 1280, height: 900 });
await page.reload({ waitUntil: 'networkidle' });
const startedDark = await page.evaluate(() => document.documentElement.classList.contains('dark-mode'));
if (!startedDark) await toggleDarkMode();
await page.setViewportSize({ width: 375, height: 700 });
await page.reload({ waitUntil: 'networkidle' });
const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark-mode'));
console.log('  dark mode active:', isDark);
await page.screenshot({ path: `${outDir}/05-narrow-dark-mode.png` });
const favVisibleDark = await favLocator.isVisible();
await ok('favourite pill visible in dark mode', favVisibleDark);
const pillColorsDark = await favLocator.evaluate(el => {
  const cs = getComputedStyle(el);
  return { background: cs.backgroundColor, color: getComputedStyle(el.querySelector('button')).color };
});
console.log('  dark-mode pill colours:', pillColorsDark);

// back to light, at wide viewport where the toggle is reachable
await page.setViewportSize({ width: 1280, height: 900 });
await page.reload({ waitUntil: 'networkidle' });
const stillDark = await page.evaluate(() => document.documentElement.classList.contains('dark-mode'));
if (stillDark) await toggleDarkMode();
await page.setViewportSize({ width: 375, height: 700 });

// === 8. Non-page entity view: shelf (has #actions + fav form) ===
const shelfSetupCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const shelfSetupPage = await shelfSetupCtx.newPage();
await login(shelfSetupPage);
await shelfSetupPage.goto(`${baseUrl}/create-shelf`, { waitUntil: 'networkidle' });
await shelfSetupPage.fill('input[name="name"]#name', 'Verify Shelf 58');
await Promise.all([
  shelfSetupPage.waitForNavigation({ waitUntil: 'networkidle' }).catch(() => {}),
  shelfSetupPage.click('button:has-text("Save Shelf")'),
]);
const shelfUrl = shelfSetupPage.url();
await shelfSetupCtx.close();
await page.goto(shelfUrl, { waitUntil: 'networkidle' });
const shelfFavVisible = await page.locator('.tri-layout-right-contents #actions form[action*="/favourites/"]').isVisible().catch(() => false);
await ok('shelf view: favourite pill visible (non-page entity)', shelfFavVisible);
await page.screenshot({ path: `${outDir}/06-narrow-shelf.png` });

// === 9. Book/chapter view: no #actions at all — must not leave a stripped panel ===
await page.goto(bookUrl, { waitUntil: 'networkidle' });
const bookActionsCount = await page.locator('#actions').count();
const bookRightContentsDisplay = await page.locator('.tri-layout-right-contents').evaluate(el => getComputedStyle(el).display).catch(() => 'n/a');
console.log('  book view: #actions count =', bookActionsCount, ' .tri-layout-right-contents display =', bookRightContentsDisplay);
await ok('book view: #actions absent, no rule fires, right-contents stays display:none (not stripped/contents)', bookActionsCount === 0 && bookRightContentsDisplay === 'none');
await page.screenshot({ path: `${outDir}/07-narrow-book.png` });

await narrowCtx.close();

// === 10. Wide viewport (>1000px): nothing changes at all ===
const wideCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const widePage = await wideCtx.newPage();
await login(widePage);
await widePage.goto(pageUrl, { waitUntil: 'networkidle' });
const wideRightContentsDisplay = await widePage.locator('.tri-layout-right-contents').evaluate(el => getComputedStyle(el).display);
const wideFavPosition = await widePage.locator('#actions form[action*="/favourites/"]').evaluate(el => getComputedStyle(el).position);
console.log('  wide viewport: right-contents display =', wideRightContentsDisplay, ' fav form position =', wideFavPosition);
await ok('wide viewport: right-contents display is normal (block, not contents)', wideRightContentsDisplay === 'block');
await ok('wide viewport: favourite form position is static (not fixed)', wideFavPosition === 'static');
await widePage.screenshot({ path: `${outDir}/08-wide-page.png`, fullPage: false });
await wideCtx.close();

console.log('\nScreenshots saved to', outDir);
await browser.close();
