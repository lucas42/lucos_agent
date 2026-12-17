import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';

const sessionToken = process.env.AITHNE_SESSION;
const baseUrl = 'http://localhost:8039';
const outputDir = '/tmp/aithne-tabs-ux';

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
    ['/admin/agents', 'agents'],
    ['/admin/grants', 'grants'],
    ['/admin/enrol', 'enrol'],
];

for (const [pagePath, name] of pages) {
    const page = await context.newPage();
    try {
        await page.goto(baseUrl + pagePath, { waitUntil: 'networkidle', timeout: 15000 });
        // Crop to just the nav area for easy comparison
        const nav = page.locator('nav.admin-nav');
        const navBox = await nav.boundingBox();
        const screenshotPath = `${outputDir}/${name}_nav.png`;
        await page.screenshot({
            path: screenshotPath,
            clip: { x: navBox.x - 20, y: navBox.y - 20, width: navBox.width + 40, height: navBox.height + 40 },
        });
        console.log(`Screenshot: ${screenshotPath}`);

        // Also full page
        await page.screenshot({ path: `${outputDir}/${name}_full.png`, fullPage: false });
        console.log(`Screenshot: ${outputDir}/${name}_full.png`);
    } finally {
        await page.close();
    }
}
await browser.close();
