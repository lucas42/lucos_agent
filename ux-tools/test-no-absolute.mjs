#!/usr/bin/env node
// Test Soundtrack no-results WITHOUT position:absolute on .ts-dropdown-content
// We inject a style override to remove the absolute positioning
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const outputDir = '/tmp/search-no-absolute';
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

await page.goto('http://localhost:8765/built.html', { waitUntil: 'networkidle' });

// Override the shadow DOM CSS to remove position:absolute from .ts-dropdown-content
// We can't inject into shadow DOM, but we can observe what happens without it by checking
// what position was before. Instead, let's just observe the current state for Soundtrack results
// to understand what works.

const colSection = page.locator('[style*="column-count"]').first();
await colSection.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);

// Click Soundtrack (second span)
await page.evaluate(() => {
    const colDiv = document.querySelector('[style*="column-count"]');
    const spans = colDiv?.querySelectorAll('span[is="lucos-search"]');
    spans?.[1]?.shadowRoot?.querySelector('.ts-control')?.click();
});
await page.waitForTimeout(500);

// Type something that HAS results (e.g. "a")
await page.keyboard.type('a');
await page.waitForTimeout(300);
await page.waitForLoadState('networkidle');
await page.waitForTimeout(1000);
await page.screenshot({ path: `${outputDir}/01-with-results.png`, fullPage: true });

const resultsInfo = await page.evaluate(() => {
    const colDiv = document.querySelector('[style*="column-count"]');
    const spans = colDiv?.querySelectorAll('span[is="lucos-search"]');
    const shadow = spans?.[1]?.shadowRoot;
    const getI = (el) => !el ? null : {
        pos: getComputedStyle(el).position,
        rect: el.getBoundingClientRect(),
    };
    return {
        span: spans?.[1]?.getBoundingClientRect(),
        dropdown: getI(shadow?.querySelector('.ts-dropdown')),
        content: getI(shadow?.querySelector('.ts-dropdown-content')),
        hasOptions: shadow?.querySelectorAll('.option').length,
    };
});
console.log('Soundtrack WITH RESULTS:', JSON.stringify(resultsInfo, null, 2));

// Now clear and type no-results
await page.keyboard.press('Control+a');
await page.keyboard.type('xyzxyzxyzxyz');
await page.waitForTimeout(300);
await page.waitForLoadState('networkidle');
await page.waitForTimeout(1000);
await page.screenshot({ path: `${outputDir}/02-no-results.png`, fullPage: true });

const noResultsInfo = await page.evaluate(() => {
    const colDiv = document.querySelector('[style*="column-count"]');
    const spans = colDiv?.querySelectorAll('span[is="lucos-search"]');
    const shadow = spans?.[1]?.shadowRoot;
    const getI = (el) => !el ? null : {
        pos: getComputedStyle(el).position,
        rect: el.getBoundingClientRect(),
    };
    return {
        span: spans?.[1]?.getBoundingClientRect(),
        dropdown: getI(shadow?.querySelector('.ts-dropdown')),
        content: getI(shadow?.querySelector('.ts-dropdown-content')),
        hasNoResults: !!shadow?.querySelector('.no-results'),
    };
});
console.log('Soundtrack NO RESULTS:', JSON.stringify(noResultsInfo, null, 2));

await browser.close();
