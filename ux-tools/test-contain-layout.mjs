#!/usr/bin/env node
/**
 * Test whether contain:layout on .ts-dropdown fixes the no-results dropdown
 * overflow for Soundtrack (col-search2, last field in column 1).
 *
 * Tests: col-search1 (Theme tune, first in col1), col-search2 (Soundtrack, last in col1).
 * For each: type a nonsense string to trigger no-results, capture bounding rects.
 */
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const outputDir = '/tmp/search-contain-layout';
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

await page.goto('http://localhost:8765/built.html', { waitUntil: 'networkidle' });

// Helper: click a shadow-DOM .ts-control, type a nonsense query, wait for no-results
async function testNoResults(spanId, label) {
    // Reload to reset state
    await page.goto('http://localhost:8765/built.html', { waitUntil: 'networkidle' });

    // Scroll the field into view
    await page.evaluate((id) => {
        const el = document.getElementById(id);
        el?.closest('div')?.scrollIntoView?.({ block: 'center' });
    }, spanId);

    await page.screenshot({ path: `${outputDir}/${label}-before.png`, fullPage: true });

    // Click the .ts-control inside the shadow root to focus
    await page.evaluate((id) => {
        const span = document.getElementById(id)?.closest('span[is="lucos-search"]');
        if (!span) return;
        const control = span.shadowRoot?.querySelector('.ts-control');
        control?.click();
    }, spanId);

    await page.waitForTimeout(300);
    await page.keyboard.type('xyzxyzxyzqqqq');
    await page.waitForTimeout(1500);

    await page.screenshot({ path: `${outputDir}/${label}-no-results.png`, fullPage: true });

    // Capture rects
    const info = await page.evaluate((id) => {
        const span = document.getElementById(id)?.closest('span[is="lucos-search"]');
        if (!span) return null;
        const shadow = span.shadowRoot;
        const dropdown = shadow?.querySelector('.ts-dropdown');
        const content = shadow?.querySelector('.ts-dropdown-content');
        const noResults = shadow?.querySelector('.no-results');
        const colContainer = document.querySelector('[style*="column-count"]');

        const r = (el) => {
            if (!el) return null;
            const rect = el.getBoundingClientRect();
            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        };

        return {
            spanId: id,
            colContainer: r(colContainer),
            dropdown: dropdown ? { rect: r(dropdown), display: getComputedStyle(dropdown).display } : null,
            content: content ? { rect: r(content), position: getComputedStyle(content).position } : null,
            hasNoResults: !!noResults,
            noResultsText: noResults?.textContent,
        };
    }, spanId);

    console.log(`\n=== ${label} (${spanId}) ===`);
    console.log(JSON.stringify(info, null, 2));

    // Check if overflow: content should be roughly within column container x range
    if (info?.content?.rect && info?.colContainer) {
        const col = info.colContainer;
        const content = info.content.rect;
        const colMidX = col.x + col.width / 2;
        const inCol1 = content.x < colMidX;
        console.log(`  → content x=${content.x.toFixed(0)}, column midpoint x=${colMidX.toFixed(0)}`);
        console.log(`  → content in column 1 (left half): ${inCol1}`);
    }

    return info;
}

const r1 = await testNoResults('col-search1', '01-theme-tune');
const r2 = await testNoResults('col-search2', '02-soundtrack');

await browser.close();

console.log('\n=== SUMMARY ===');
const colMid = r1?.colContainer ? r1.colContainer.x + r1.colContainer.width / 2 : 640;
for (const [label, info] of [['Theme tune', r1], ['Soundtrack', r2]]) {
    if (!info?.content?.rect) { console.log(`${label}: no content data`); continue; }
    const cx = info.content.rect.x;
    const ok = cx < colMid;
    console.log(`${label} (${info.spanId}): content.x=${cx.toFixed(0)}, in col1=${ok} ${ok ? '✓' : '✗ OVERFLOW'}`);
}

console.log('\nScreenshots saved to:', outputDir);
