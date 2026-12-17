/**
 * Interactive test script for aithne admin agents page.
 * Tests: provision → secret panel, revoke confirm, keyboard nav.
 */
import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const sessionToken = process.env.AITHNE_SESSION;
const baseUrl = 'http://localhost:8039';
const outputDir = '/tmp/aithne-interact-ux';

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

// 1. Test: provision machine key → secret panel appears
console.log('Test 1: Provision machine key');
await page.click('#provisionBtn');
await page.waitForFunction(() => !document.getElementById('secretPanel').hidden, { timeout: 10000 });
await page.screenshot({ path: `${outputDir}/01_secret_panel.png`, fullPage: true });
console.log('  ✅ Secret panel appeared');

// Check all 4 fields are populated
const clientId = await page.inputValue('#secretClientId');
const secret   = await page.inputValue('#secretValue');
const principalId = await page.inputValue('#secretPrincipalId');
const credId   = await page.inputValue('#secretCredentialId');
console.log(`  client_id: ${clientId}, secret non-empty: ${secret.length > 0}, principal_id: ${principalId.length > 0}, cred_id: ${credId.length > 0}`);

// 2. Test: revoke confirm prompt appears
console.log('\nTest 2: Revoke confirm prompt');
// Find the first revoke button in the machine keys table (not the secret panel)
const revokeBtn = page.locator('#keysBody button[data-cred-id]').first();
await revokeBtn.click();
await page.waitForSelector('.confirm-row', { timeout: 5000 });
await page.screenshot({ path: `${outputDir}/02_revoke_confirm.png`, fullPage: true });
console.log('  ✅ Confirm row appeared');

// 3. Test: cancel restores the Revoke button
console.log('\nTest 3: Cancel restores Revoke button');
await page.click('.cancel-btn');
await page.waitForFunction(() => !document.querySelector('.confirm-row'), { timeout: 5000 });
const revokeRestored = await page.locator('#keysBody button[data-cred-id]').count();
await page.screenshot({ path: `${outputDir}/03_after_cancel.png`, fullPage: true });
console.log(`  ✅ After cancel, Revoke buttons present: ${revokeRestored}`);

// 4. Test: confirm revoke updates status
console.log('\nTest 4: Confirm revoke');
const firstRevoke = page.locator('#keysBody button[data-cred-id]').first();
await firstRevoke.click();
await page.waitForSelector('.confirm-row', { timeout: 5000 });
await page.click('.confirm-btn');
await page.waitForFunction(() => !document.querySelector('.confirm-row'), { timeout: 10000 });
await page.screenshot({ path: `${outputDir}/04_after_revoke.png`, fullPage: true });
console.log('  ✅ Revoke completed');

// 5. Test: grant scope form
console.log('\nTest 5: Grant scope form visible');
const grantBtn = page.locator('#grantBtn');
const grantBtnVisible = await grantBtn.isVisible();
console.log(`  grant button visible: ${grantBtnVisible}`);

// 6. Test: keyboard navigation — tab through the page
console.log('\nTest 6: Keyboard tab navigation');
await page.keyboard.press('Tab');
await page.keyboard.press('Tab');
await page.keyboard.press('Tab');
const focusedElement = await page.evaluate(() => {
    const el = document.activeElement;
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className ? '.' + el.className.replace(/\s+/g, '.') : ''}`;
});
console.log(`  Focus after 3 tabs: ${focusedElement}`);

// 7. Test: admin nav links all present
console.log('\nTest 7: Admin nav links');
const navLinks = await page.locator('nav.admin-nav a').allTextContents();
console.log(`  Nav links: ${navLinks.join(', ')}`);

// 8. Test: narrow viewport (320px)
console.log('\nTest 8: Narrow viewport (320px)');
await page.setViewportSize({ width: 320, height: 568 });
await page.screenshot({ path: `${outputDir}/08_narrow.png`, fullPage: true });
console.log('  ✅ Narrow viewport screenshot taken');

await browser.close();
console.log('\nAll tests done. Screenshots in', outputDir);
