#!/usr/bin/env node
/**
 * Inspection script for lucos_worlds#58 — creates a test book/page if needed,
 * then dumps the right-sidebar Actions markup, the favourite form,
 * .back-to-top, and relevant computed z-index / position values so the CSS
 * facts in the issue can be checked against a running instance rather than
 * taken on faith.
 */
import { chromium } from 'playwright';

const baseUrl = process.argv[2] || 'http://localhost:8040';

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await page.fill('#email', 'admin@admin.com');
await page.fill('#password', 'password');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => {}),
  page.click('#login-form button.button'),
]);
await page.waitForLoadState('networkidle').catch(() => {});

// Create a book
await page.goto(`${baseUrl}/create-book`, { waitUntil: 'networkidle' });
await page.fill('form[action*="/books"] input[name="name"]', 'Inspect Book 58');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'networkidle' }),
  page.click('form[action*="/books"] button[type="submit"]'),
]);
const bookUrl = page.url();
console.log('book url', bookUrl);

// Create a page directly in the book
await page.goto(`${bookUrl}/create-page`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.fill('input[name="name"]#name', 'Inspect Page 58');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'networkidle' }).catch(() => {}),
  page.click('button:has-text("Save Page")'),
]);
await page.waitForTimeout(1000);
console.log('page url', page.url());

const actionsHtml = await page.locator('#actions').innerHTML().catch(e => `ERROR: ${e.message}`);
console.log('\n=== #actions innerHTML ===');
console.log(actionsHtml);

const backToTopCount = await page.locator('.back-to-top').count();
console.log('\n=== .back-to-top count ===', backToTopCount);
if (backToTopCount > 0) {
  const styles = await page.locator('.back-to-top').evaluate(el => {
    const cs = getComputedStyle(el);
    return { position: cs.position, bottom: cs.bottom, right: cs.right, left: cs.left, zIndex: cs.zIndex };
  });
  console.log('.back-to-top computed:', styles);
}

for (const sel of ['.tri-layout-sides', '.tri-layout-middle', '.tri-layout-right', '.tri-layout-right-contents', '.tri-layout-container', '.tri-layout-left', '.tri-layout-left-contents']) {
  const count = await page.locator(sel).count();
  if (count === 0) { console.log(`\n${sel}: NOT FOUND`); continue; }
  const styles = await page.locator(sel).first().evaluate(el => {
    const cs = getComputedStyle(el);
    return { display: cs.display, position: cs.position, zIndex: cs.zIndex, gridRow: cs.gridRow };
  });
  console.log(`\n${sel} computed:`, styles);
}

console.log('\npage url for reuse:', page.url());

await browser.close();
