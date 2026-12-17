import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const sessionToken = process.env.AITHNE_SESSION;
const baseUrl = 'http://localhost:8039';
const outputDir = '/tmp/aithne-admin-ux';

await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });

if (sessionToken) {
    await context.addCookies([{
        name: 'aithne_session', value: sessionToken,
        domain: 'localhost', path: '/', httpOnly: false, secure: false,
    }]);
}

const pages = [
    ['/admin/agents?slug=lucos-test-agent', 'agent_detail'],
    ['/admin/grants', 'admin_grants'],
    ['/admin/enrol', 'admin_enrol'],
];

for (const [pagePath, name] of pages) {
    const url = baseUrl + pagePath;
    const page = await context.newPage();
    try {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 15000 });
        const screenshotPath = `${outputDir}/${name}.png`;
        await page.screenshot({ path: screenshotPath, fullPage: true });
        console.log(`Screenshot: ${screenshotPath}`);
    } catch (err) {
        console.error(`Failed ${url}: ${err.message}`);
    } finally { await page.close(); }
}
await browser.close();
