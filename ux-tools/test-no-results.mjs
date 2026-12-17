#!/usr/bin/env node
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const outputDir = '/tmp/search-no-results';
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

await page.goto('http://localhost:8765/built.html', { waitUntil: 'networkidle' });
await page.screenshot({ path: `${outputDir}/01-initial.png`, fullPage: true });
console.log('01-initial');

const colSection = page.locator('[style*="column-count"]').first();
await colSection.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await page.screenshot({ path: `${outputDir}/02-col-section.png`, fullPage: true });
console.log('02-col-section');

await page.evaluate(() => {
    const colDiv = document.querySelector('[style*="column-count"]');
    const firstSearch = colDiv?.querySelector('span[is="lucos-search"]');
    const shadow = firstSearch?.shadowRoot;
    shadow?.querySelector('.ts-control')?.click();
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${outputDir}/03-after-click.png`, fullPage: true });
console.log('03-after-click');

await page.keyboard.type('xyzxyzxyzxyz');
await page.waitForTimeout(300);
await page.screenshot({ path: `${outputDir}/04-typing.png`, fullPage: true });
console.log('04-typing');

await page.waitForLoadState('networkidle');
await page.waitForTimeout(1000);
await page.screenshot({ path: `${outputDir}/05-no-results.png`, fullPage: true });
console.log('05-no-results');

const info = await page.evaluate(() => {
    const colDiv = document.querySelector('[style*="column-count"]');
    const colRect = colDiv?.getBoundingClientRect();
    const firstSearch = colDiv?.querySelector('span[is="lucos-search"]');
    const shadow = firstSearch?.shadowRoot;
    const getI = (el) => !el ? null : {
        pos: getComputedStyle(el).position,
        display: getComputedStyle(el).display,
        width: getComputedStyle(el).width,
        height: getComputedStyle(el).height,
        rect: el.getBoundingClientRect(),
    };
    return {
        colRect,
        dropdown: getI(shadow?.querySelector('.ts-dropdown')),
        content: getI(shadow?.querySelector('.ts-dropdown-content')),
        hasNoResults: !!shadow?.querySelector('.no-results'),
        noText: shadow?.querySelector('.no-results')?.textContent,
        dropdownStyle: shadow?.querySelector('.ts-dropdown')?.getAttribute('style'),
    };
});
console.log('Diagnostics:', JSON.stringify(info, null, 2));

await browser.close();
