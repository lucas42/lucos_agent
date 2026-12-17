import { chromium } from 'playwright';
const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
await page.goto('http://localhost:8040/login', { waitUntil: 'networkidle' });
await page.fill('#email', 'admin@admin.com');
await page.fill('#password', 'password');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => {}),
  page.click('#login-form button.button'),
]);
await page.waitForLoadState('networkidle').catch(() => {});
const headerOuter = await page.locator('header').first().evaluate(n => `<header class="${n.className}" id="${n.id}">`);
console.log(headerOuter);
const count = await page.locator('.primary-background').count();
console.log('primary-background count on page:', count);
for (let i=0;i<count;i++){
  const el = page.locator('.primary-background').nth(i);
  const info = await el.evaluate(n => ({tag:n.tagName, cls:n.className, text:(n.innerText||'').slice(0,40)}));
  console.log(JSON.stringify(info));
}
await browser.close();
