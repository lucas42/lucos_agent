#!/usr/bin/env node
/**
 * Debug the width issue: inspect computed style, inline style, and
 * the dropdown element's actual rect when the JS fix runs.
 */
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const outputDir = '/tmp/search-width-debug';
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

// Log console messages from the page for debugging
page.on('console', msg => console.log('[page]', msg.text()));

await page.goto('http://localhost:8765/built.html', { waitUntil: 'networkidle' });

// Inject a monitoring patch before opening the dropdown
await page.evaluate(() => {
    // Find the col-search2 span
    const select2 = document.getElementById('col-search2');
    const span2 = select2?.closest('span[is="lucos-search"]');
    const shadow2 = span2?.shadowRoot;
    if (!shadow2) { console.log('no shadow2'); return; }

    const ts = select2?.tomselect;
    if (!ts) { console.log('no tomselect'); return; }

    const content = ts.dropdown_content;
    const dropdown = ts.dropdown;

    console.log('Before open: content.style.width=' + content.style.width);
    console.log('Before open: content.style.position=' + content.style.position);

    // Monkey-patch dropdown_open to log args
    const origOn = ts.on.bind(ts);
    // Can't intercept old handlers, but we can add a NEW one that runs after
    ts.on('dropdown_open', function(dd) {
        const rect = dd.getBoundingClientRect();
        console.log('dropdown_open fired: dd.rect=' + JSON.stringify({x: rect.x.toFixed(1), y: rect.y.toFixed(1), w: rect.width.toFixed(1), h: rect.height.toFixed(1)}));
        console.log('dropdown_open: content.style.width AFTER fix=' + content.style.width);
        console.log('dropdown_open: content.style.position AFTER fix=' + content.style.position);
        console.log('dropdown_open: computed width=' + getComputedStyle(content).width);
    });
});

// Scroll so col-search2 is visible
await page.evaluate(() => {
    document.getElementById('col-search2')?.closest('div')?.scrollIntoView({ block: 'center' });
});

// Click the ts-control for col-search2
await page.evaluate(() => {
    const span = document.getElementById('col-search2')?.closest('span[is="lucos-search"]');
    span?.shadowRoot?.querySelector('.ts-control')?.click();
});
await page.waitForTimeout(300);
await page.keyboard.type('xyzxyz');
await page.waitForTimeout(1500);

// Take screenshot
await page.screenshot({ path: `${outputDir}/soundtrack-no-results.png`, fullPage: true });

// Read final state
const state = await page.evaluate(() => {
    const select2 = document.getElementById('col-search2');
    const span2 = select2?.closest('span[is="lucos-search"]');
    const shadow2 = span2?.shadowRoot;
    const ts = select2?.tomselect;
    if (!shadow2 || !ts) return null;

    const content = ts.dropdown_content;
    const dropdown = ts.dropdown;
    const noResults = shadow2.querySelector('.no-results');

    const r = (el) => {
        const rect = el.getBoundingClientRect();
        return { x: rect.x.toFixed(1), y: rect.y.toFixed(1), w: rect.width.toFixed(1), h: rect.height.toFixed(1) };
    };

    return {
        inlineStyle_position: content.style.position,
        inlineStyle_width: content.style.width,
        inlineStyle_top: content.style.top,
        inlineStyle_left: content.style.left,
        computedWidth: getComputedStyle(content).width,
        computedPosition: getComputedStyle(content).position,
        contentRect: r(content),
        dropdownRect: r(dropdown),
        hasNoResults: !!noResults,
        noResultsText: noResults?.textContent,
    };
});

console.log('\nFinal state:', JSON.stringify(state, null, 2));
await browser.close();
console.log('\nScreenshot:', `${outputDir}/soundtrack-no-results.png`);
