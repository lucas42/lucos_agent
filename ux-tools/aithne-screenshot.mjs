#!/usr/bin/env node
/**
 * One-off Playwright screenshot helper for aithne admin pages
 * that use cookie-based auth (aithne_session).
 */
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const sessionToken = process.env.AITHNE_SESSION;
const baseUrl = 'http://localhost:8039';
const outputDir = '/tmp/aithne-admin-ux';

await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
});

// Set the session cookie before navigating.
if (sessionToken) {
    await context.addCookies([{
        name: 'aithne_session',
        value: sessionToken,
        domain: 'localhost',
        path: '/',
        httpOnly: false,
        secure: false,
    }]);
}

const pages = [
    '/admin/agents',
    '/admin/agents?slug=lucos-agent-alpha',
];

for (const pagePath of pages) {
    const url = baseUrl + pagePath;
    const page = await context.newPage();
    try {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 15000 });
        const safeName = pagePath.replace(/[/?=&]/g, '_').replace(/^_/, '') || 'root';
        const screenshotPath = `${outputDir}/${safeName}.png`;
        await page.screenshot({ path: screenshotPath, fullPage: true });
        console.log(`Screenshot: ${screenshotPath}`);
    } catch (err) {
        console.error(`Failed to load ${url}: ${err.message}`);
    } finally {
        await page.close();
    }
}

await browser.close();
