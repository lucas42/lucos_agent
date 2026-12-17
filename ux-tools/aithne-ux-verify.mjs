#!/usr/bin/env node
/**
 * UX verification screenshots for lucos_aithne PR #40 (admin-invite-enrolment).
 *
 * Captures all key surfaces:
 *  - /auth/login (static page, no auth)
 *  - /admin/enrol (admin page, cookie auth)
 *  - /enrol?token=... — new enrolment state
 *  - /enrol?token=... — recovery state (principal has existing credential)
 *  - /enrol?token=invalid — not_found error
 *  - /enrol?token=expired — expired error
 *  - /enrol?token=used — used error
 */

import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const BASE = 'http://localhost:8039';
const OUT  = '/tmp/aithne-ux';

const ADMIN_JWT        = process.env.ADMIN_JWT;
const NEW_TOKEN        = process.env.NEW_TOKEN;
const RECOVERY_TOKEN   = process.env.RECOVERY_TOKEN;
const EXPIRED_TOKEN    = process.env.EXPIRED_TOKEN;
const USED_TOKEN       = process.env.USED_TOKEN;

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
});

async function shot(label, url, cookieName, cookieValue) {
    const page = await context.newPage();
    if (cookieName && cookieValue) {
        await context.addCookies([{
            name: cookieName,
            value: cookieValue,
            domain: 'localhost',
            path: '/',
        }]);
    }
    try {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 15000 });
        const path = `${OUT}/${label}.png`;
        await page.screenshot({ path, fullPage: true });
        console.log(`✓ ${label}: ${path}`);
    } catch (err) {
        console.error(`✗ ${label}: ${err.message}`);
    } finally {
        await page.close();
    }
}

// Static pages — no auth
await shot('login', `${BASE}/auth/login`);

// Admin enrol page — needs aithne_session cookie
await shot('admin-enrol', `${BASE}/admin/enrol`, 'aithne_session', ADMIN_JWT);

// New enrolment page — public, needs valid invite token
await shot('enrol-new', `${BASE}/enrol?token=${encodeURIComponent(NEW_TOKEN)}`);

// Recovery page — same route, principal has existing credentials
await shot('enrol-recovery', `${BASE}/enrol?token=${encodeURIComponent(RECOVERY_TOKEN)}`);

// Error pages
await shot('enrol-error-not-found', `${BASE}/enrol?token=definitely-invalid-junk-token`);
await shot('enrol-error-expired',   `${BASE}/enrol?token=${encodeURIComponent(EXPIRED_TOKEN)}`);
await shot('enrol-error-used',      `${BASE}/enrol?token=${encodeURIComponent(USED_TOKEN)}`);

await browser.close();
console.log(`\nAll screenshots saved to ${OUT}/`);
