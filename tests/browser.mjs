// Looks at the built demo the way people will: phone, tablet and laptop, light and dark.
//   sohrab demo --out site && node tests/browser.mjs site shots
// Needs Playwright with Chromium. Fails on a page error, sideways scrolling or a target under 44 px.
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { basename, extname, join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const [site = 'site', shots = 'shots'] = process.argv.slice(2);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

const server = createServer((request, response) => {
  const name = basename(new URL(request.url, 'http://x').pathname) || 'index.html';
  try {
    const body = readFileSync(join(site, name));
    response.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'content-security-policy': CSP });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, done));
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch();
const problems = [];
const PAGES = ['inbox', 'rules', 'rules/1', 'rules/new', 'live', 'stats', 'settings'];
for (const [device, width, height] of [['phone', 360, 740], ['tablet', 820, 1180], ['laptop', 1366, 768]]) {
  for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, hasTouch: device !== 'laptop' });
    page.on('pageerror', (error) => console.log(error.message, error.stack?.slice(0, 500)) || problems.push(`${device} ${scheme}: ${error.message}`));
    page.on('console', (message) => message.type() === 'error' && problems.push(`${device} ${scheme}: ${message.text()}`));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForSelector('.shell');
    const check = async (name) => {
      await page.waitForTimeout(500);
      const found = await page.evaluate(() => ({
        sideways: document.documentElement.scrollWidth - innerWidth,
        // a control inside a label is as big as the label; chart columns are read by sliding over them
        small: [...document.querySelectorAll('button, a[href], select, input:not([type=file])')]
          .filter((e) => !e.closest('.bars'))
          .map((e) => (['checkbox', 'radio'].includes(e.type) ? e.closest('label') ?? e : e))
          .map((e) => [e, e.getBoundingClientRect()])
          .filter(([, box]) => box.width > 0 && (box.height < 43.5 || box.width < 43.5))
          .map(([e, box]) => `${e.className || e.tagName} «${(e.textContent || e.ariaLabel || '').slice(0, 20)}» ${Math.round(box.width)}x${Math.round(box.height)}`),
      }));
      if (found.sideways > 0) problems.push(`${device} ${scheme} ${name}: scrolls sideways by ${found.sideways}px`);
      if (found.small.length) problems.push(`${device} ${scheme} ${name}: small ${[...new Set(found.small)].slice(0, 6).join('; ')}`);
      await page.screenshot({ path: join(shots, `${device}-${scheme}-${name.replace('/', '-')}.png`) });
    };
    for (const route of PAGES) {
      await page.evaluate((r) => { location.hash = `/${r}`; }, route);
      await check(route);
    }
    await page.evaluate(() => { location.hash = '/inbox'; });
    await page.waitForTimeout(800);
    if (!(await page.locator('button.message').count())) problems.push(`${device} ${scheme}: empty inbox: ${(await page.locator('main').innerText()).slice(0, 300)}`);
    else await page.locator('button.message').first().click();
    await check('message');
    await page.close();
  }
}
await browser.close();
server.close();
console.log(problems.length ? problems.join('\n') : 'no problems');
process.exitCode = problems.length ? 1 : 0;
