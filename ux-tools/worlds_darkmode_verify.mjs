import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const outputDir = '/tmp/worlds-darkmode-verify';
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

await page.goto('http://localhost:8040/login', { waitUntil: 'networkidle' });
await page.fill('#email', 'admin@admin.com');
await page.fill('#password', 'password');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(e => console.log('nav wait:', e.message)),
  page.click('#login-form button.button'),
]);
await page.waitForLoadState('networkidle').catch(() => {});

const htmlClass = await page.evaluate(() => document.documentElement.className);
console.log('html class on load (should already be dark-mode from earlier toggle):', htmlClass);

await page.screenshot({ path: `${outputDir}/01_dashboard.png`, fullPage: true });

// Visit the test page created earlier.
await page.goto('http://localhost:8040/books/ux-test-book/page/ux-test-pagesome-body-text-with-a-link', { waitUntil: 'networkidle' });
await page.screenshot({ path: `${outputDir}/02_page.png`, fullPage: true });

// Toggle back to light mode and screenshot for comparison.
await page.locator('button:has-text("Light Mode"), button:has-text("Dark Mode")').first().evaluate(node => node.click());
await page.waitForTimeout(500);
const htmlClass2 = await page.evaluate(() => document.documentElement.className);
console.log('html class after toggling again:', htmlClass2);
await page.screenshot({ path: `${outputDir}/03_page_other_mode.png`, fullPage: true });

// 320px mobile viewport check, dark mode
await page.setViewportSize({ width: 320, height: 700 });
await page.reload({ waitUntil: 'networkidle' });
await page.screenshot({ path: `${outputDir}/04_mobile.png`, fullPage: true });

await browser.close();
