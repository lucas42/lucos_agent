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
const cls = await page.evaluate(() => document.documentElement.className);
if (!cls.includes('dark-mode')) {
  await page.locator('button:has-text("Dark Mode"), button:has-text("Light Mode")').first().evaluate(n => n.click());
  await page.waitForTimeout(300);
}
await page.goto('http://localhost:8040/books/ux-test-book/page/ux-test-pagesome-body-text-with-a-link', { waitUntil: 'networkidle' });

const tabs = await page.locator('.tri-layout-mobile-tab').elementHandles();
for (const t of tabs) {
  const info = await t.evaluate(node => {
    const cs = getComputedStyle(node);
    return { text: node.innerText, color: cs.color, bg: cs.backgroundColor, ariaSelected: node.getAttribute('aria-selected') };
  });
  console.log(JSON.stringify(info));
}
await browser.close();
