import { chromium } from 'playwright';
const outputDir = '/tmp/worlds-darkmode-final';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
await page.goto('http://localhost:8040/login', { waitUntil: 'networkidle' });
await page.fill('#email', 'admin@admin.com');
await page.fill('#password', 'password');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => {}),
  page.click('#login-form button.button'),
]);
await page.waitForLoadState('networkidle').catch(() => {});
console.log('mode on load:', await page.evaluate(() => document.documentElement.className));
await page.screenshot({ path: `${outputDir}/01_dashboard_dark.png`, fullPage: true });
await page.goto('http://localhost:8040/books/ux-test-book/page/ux-test-pagesome-body-text-with-a-link', { waitUntil: 'networkidle' });
await page.screenshot({ path: `${outputDir}/02_page_dark.png`, fullPage: true });

// toggle to light, screenshot both again for comparison
await page.locator('button:has-text("Light Mode"), button:has-text("Dark Mode")').first().evaluate(n => n.click());
await page.waitForTimeout(400);
console.log('mode after toggle:', await page.evaluate(() => document.documentElement.className));
await page.screenshot({ path: `${outputDir}/03_page_light.png`, fullPage: true });
await page.goto('http://localhost:8040/', { waitUntil: 'networkidle' });
await page.screenshot({ path: `${outputDir}/04_dashboard_light.png`, fullPage: true });

// mobile viewport, dark mode
await page.locator('button:has-text("Light Mode"), button:has-text("Dark Mode")').first().evaluate(n => n.click());
await page.waitForTimeout(300);
await page.setViewportSize({ width: 320, height: 700 });
await page.goto('http://localhost:8040/books/ux-test-book/page/ux-test-pagesome-body-text-with-a-link', { waitUntil: 'networkidle' });
await page.screenshot({ path: `${outputDir}/05_mobile_dark.png`, fullPage: true });

await browser.close();
