#!/usr/bin/env node
/**
 * Verify that:
 * 1. The Language field (col-search3, preloaded) shows results in column 2 (correct)
 * 2. The Soundtrack field shows results in column 1 when actual results are available
 * 3. After closing the dropdown, position style is reset (no stale fixed positioning)
 */
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const outputDir = '/tmp/search-results-test';
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

// --- Test 1: Language field (col-search3, preloaded, column 2) ---
await page.goto('http://localhost:8765/built.html', { waitUntil: 'networkidle' });
await page.waitForTimeout(2000); // Let preload settle

await page.evaluate(() => {
    const span = document.getElementById('col-search3')?.closest('span[is="lucos-search"]');
    span?.shadowRoot?.querySelector('.ts-control')?.click();
});
await page.waitForTimeout(300);
await page.keyboard.type('en');
await page.waitForTimeout(2000);

await page.screenshot({ path: `${outputDir}/01-language-results.png`, fullPage: true });

const lang = await page.evaluate(() => {
    const select = document.getElementById('col-search3');
    const shadow = select?.closest('span[is="lucos-search"]')?.shadowRoot;
    const ts = select?.tomselect;
    if (!shadow || !ts) return null;
    const content = ts.dropdown_content;
    const options = shadow.querySelectorAll('.option');
    const r = (el) => { const rect = el.getBoundingClientRect(); return { x: rect.x.toFixed(0), y: rect.y.toFixed(0), w: rect.width.toFixed(0), h: rect.height.toFixed(0) }; };
    return {
        contentPosition: getComputedStyle(content).position,
        contentRect: r(content),
        inlineStyle: { position: content.style.position, top: content.style.top, left: content.style.left, width: content.style.width },
        optionCount: options.length,
    };
});
console.log('\n=== Language (col-search3, column 2) with results ===');
console.log(JSON.stringify(lang, null, 2));
const colMid = 640;
const langX = parseFloat(lang?.contentRect?.x || 0);
console.log(`  → content x=${langX}, expected x ≥ ${colMid} (column 2)`);
console.log(`  → in column 2: ${langX >= colMid ? '✓' : '✗ WRONG COLUMN'}`);

// --- Test 2: Soundtrack (col-search2, column 1) — close then check styles reset ---
await page.goto('http://localhost:8765/built.html', { waitUntil: 'networkidle' });

await page.evaluate(() => {
    const span = document.getElementById('col-search2')?.closest('span[is="lucos-search"]');
    span?.shadowRoot?.querySelector('.ts-control')?.click();
});
await page.waitForTimeout(300);
await page.keyboard.type('xyzxyz');
await page.waitForTimeout(1500);

// Take screenshot while dropdown is open
await page.screenshot({ path: `${outputDir}/02-soundtrack-open.png`, fullPage: true });

// Close the dropdown by pressing Escape
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

await page.screenshot({ path: `${outputDir}/03-soundtrack-closed.png`, fullPage: true });

const closed = await page.evaluate(() => {
    const select = document.getElementById('col-search2');
    const ts = select?.tomselect;
    if (!ts) return null;
    const content = ts.dropdown_content;
    return {
        isOpen: ts.isOpen,
        inlineStyle: { position: content.style.position, top: content.style.top, left: content.style.left, width: content.style.width },
        computedPosition: getComputedStyle(content).position,
    };
});
console.log('\n=== Soundtrack (col-search2) after dropdown close ===');
console.log(JSON.stringify(closed, null, 2));
const posReset = !closed?.inlineStyle?.position;
console.log(`  → position style cleared: ${posReset ? '✓' : '✗ STALE FIXED POSITION'}`);

// --- Test 3: Soundtrack with actual results (type single char) ---
await page.goto('http://localhost:8765/built.html', { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);

await page.evaluate(() => {
    const span = document.getElementById('col-search2')?.closest('span[is="lucos-search"]');
    span?.shadowRoot?.querySelector('.ts-control')?.click();
});
await page.waitForTimeout(300);
await page.keyboard.type('a');
await page.waitForTimeout(3000); // Allow API time

await page.screenshot({ path: `${outputDir}/04-soundtrack-with-results.png`, fullPage: true });

const withResults = await page.evaluate(() => {
    const select = document.getElementById('col-search2');
    const shadow = select?.closest('span[is="lucos-search"]')?.shadowRoot;
    const ts = select?.tomselect;
    if (!shadow || !ts) return null;
    const content = ts.dropdown_content;
    const options = shadow.querySelectorAll('.option');
    const noResults = shadow.querySelector('.no-results');
    const r = (el) => { const rect = el.getBoundingClientRect(); return { x: rect.x.toFixed(0), y: rect.y.toFixed(0), w: rect.width.toFixed(0), h: rect.height.toFixed(0) }; };
    return {
        isOpen: ts.isOpen,
        contentPosition: getComputedStyle(content).position,
        contentRect: r(content),
        optionCount: options.length,
        hasNoResults: !!noResults,
    };
});
console.log('\n=== Soundtrack (col-search2) with search results ===');
console.log(JSON.stringify(withResults, null, 2));
if (withResults?.isOpen) {
    const x = parseFloat(withResults.contentRect.x);
    console.log(`  → content x=${x}, expected x < ${colMid} (column 1)`);
    console.log(`  → in column 1: ${x < colMid ? '✓' : '✗ OVERFLOW'}`);
} else {
    console.log('  → dropdown not open (API may not have returned results)');
}

await browser.close();

console.log('\nScreenshots saved to:', outputDir);
