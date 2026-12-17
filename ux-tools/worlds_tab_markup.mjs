import { chromium } from 'playwright';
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
await page.goto('http://localhost:8040/books/ux-test-book/page/ux-test-pagesome-body-text-with-a-link', { waitUntil: 'networkidle' });
const html = await page.locator('.tri-layout-mobile-tabs').innerHTML();
console.log(html.slice(0, 2000));
await browser.close();
