#!/usr/bin/env node
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const outputDir = '/tmp/search-soundtrack';
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

await page.goto('http://localhost:8765/built.html', { waitUntil: 'networkidle' });

const colSection = page.locator('[style*="column-count"]').first();
await colSection.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);

// Click the SOUNDTRACK field (col-search2) in the multi-column section
await page.evaluate(() => {
    const colDiv = document.querySelector('[style*="column-count"]');
    const spans = colDiv?.querySelectorAll('span[is="lucos-search"]');
    // col-search2 is the second span
    const soundtrack = spans?.[1];
    if (!soundtrack) { console.log('no soundtrack'); return; }
    soundtrack.shadowRoot?.querySelector('.ts-control')?.click();
    console.log('clicked soundtrack');
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${outputDir}/01-focus.png`, fullPage: true });
console.log('01-focus');

await page.keyboard.type('xyzxyzxyzxyz');
await page.waitForTimeout(300);
await page.screenshot({ path: `${outputDir}/02-typing.png`, fullPage: true });
console.log('02-typing');

await page.waitForLoadState('networkidle');
await page.waitForTimeout(1000);
await page.screenshot({ path: `${outputDir}/03-no-results.png`, fullPage: true });
console.log('03-no-results');

const info = await page.evaluate(() => {
    const colDiv = document.querySelector('[style*="column-count"]');
    const colRect = colDiv?.getBoundingClientRect();
    const spans = colDiv?.querySelectorAll('span[is="lucos-search"]');
    const soundtrack = spans?.[1];
    const shadow = soundtrack?.shadowRoot;
    const getI = (el) => !el ? null : {
        pos: getComputedStyle(el).position,
        width: getComputedStyle(el).width,
        height: getComputedStyle(el).height,
        rect: el.getBoundingClientRect(),
    };
    const spanRect = soundtrack?.getBoundingClientRect();
    return {
        colRect,
        spanRect,
        dropdown: getI(shadow?.querySelector('.ts-dropdown')),
        content: getI(shadow?.querySelector('.ts-dropdown-content')),
        hasNoResults: !!shadow?.querySelector('.no-results'),
        noText: shadow?.querySelector('.no-results')?.textContent,
    };
});
console.log('Soundtrack diagnostics:', JSON.stringify(info, null, 2));

await browser.close();
