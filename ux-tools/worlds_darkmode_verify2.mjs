import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';
const outputDir = '/tmp/worlds-darkmode-verify';
await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 320, height: 700 } });
const page = await context.newPage();
await page.goto('http://localhost:8040/login', { waitUntil: 'networkidle' });
await page.fill('#email', 'admin@admin.com');
await page.fill('#password', 'password');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => {}),
  page.click('#login-form button.button'),
]);
await page.waitForLoadState('networkidle').catch(() => {});
// toggle to dark (currently light after previous script's toggle)
const menuClass = await page.evaluate(() => document.documentElement.className);
console.log('class before:', menuClass);
if (!menuClass.includes('dark-mode')) {
  // mobile header collapses the toggle into the hamburger menu; force via JS click regardless of visibility
  const toggle = page.locator('button:has-text("Dark Mode"), button:has-text("Light Mode")').first();
  await toggle.evaluate(node => node.click());
  await page.waitForTimeout(300);
}
console.log('class after:', await page.evaluate(() => document.documentElement.className));
await page.goto('http://localhost:8040/books/ux-test-book/page/ux-test-pagesome-body-text-with-a-link', { waitUntil: 'networkidle' });
await page.screenshot({ path: `${outputDir}/05_mobile_dark.png`, fullPage: true });
await browser.close();
