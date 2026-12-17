/**
 * Tests grant revoke via the admin agents UI.
 */
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const sessionToken = process.env.AITHNE_SESSION;
const baseUrl = 'http://localhost:8039';
const outputDir = '/tmp/aithne-grant-ux';

await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });

if (sessionToken) {
    await context.addCookies([{
        name: 'aithne_session', value: sessionToken,
        domain: 'localhost', path: '/', httpOnly: false, secure: false,
    }]);
}

const page = await context.newPage();
await page.goto(`${baseUrl}/admin/agents?slug=lucos-test-agent`, { waitUntil: 'networkidle', timeout: 15000 });

// Screenshot initial state — should show grants including eolas:read
await page.screenshot({ path: `${outputDir}/01_before_grant_revoke.png`, fullPage: true });

// Find the eolas:read grant row and click its Revoke button
const grantRevokeBtn = page.locator('#grantsBody button[data-grant-id]').first();
const grantRevokeCount = await grantRevokeBtn.count();
console.log(`Grant Revoke buttons visible: ${grantRevokeCount}`);

if (grantRevokeCount > 0) {
    await grantRevokeBtn.click();
    // Wait for the row to get the "Revoked" badge (the button should disappear or change)
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${outputDir}/02_after_grant_revoke.png`, fullPage: true });

    // Check the button is gone and a badge appeared
    const remaining = await page.locator('#grantsBody button[data-grant-id]').count();
    console.log(`Grant Revoke buttons after revoke: ${remaining}`);
}

// Also test: Grant scope form — pick "eolas:write" and submit
console.log('Testing grant scope form...');
await page.selectOption('#scopeSelect', 'eolas:write');
const envValue = await page.inputValue('#envInput');
console.log(`Environment pre-filled: ${envValue}`);
await page.click('#grantBtn');
// Should reload the page
await page.waitForLoadState('networkidle');
await page.screenshot({ path: `${outputDir}/03_after_grant_scope.png`, fullPage: true });
console.log('Grant scope form submitted, page reloaded');

await browser.close();
console.log('Done. Screenshots in', outputDir);
