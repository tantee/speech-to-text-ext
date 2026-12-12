// Renders assets/icon.svg to the PNG sizes Chrome needs (public/icons/). Run after changing the SVG.
// The SVG is the 128 px icon: a 112 px mark with an 8 px transparent margin (Chrome's guideline for the 128 px icon).
// Smaller sizes keep that margin in scale (48 px: 3 px), except the toolbar sizes: 16 px and 32 px (16 px at 2x) are
// drawn edge to edge, the way other toolbar icons fill their 16 px slot; with a margin Phut looks smaller next to them.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const svg = readFileSync(new URL('../assets/icon.svg', import.meta.url), 'utf8');
const mark = svg.replace('viewBox="0 0 128 128"', 'viewBox="8 8 112 112"');
const MARGIN = { 16: 0, 32: 0, 48: 3, 128: 8 };
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [size, m] of Object.entries(MARGIN).map(([s, m]) => [Number(s), m])) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style><img src="data:image/svg+xml;base64,${Buffer.from(mark).toString('base64')}" width="${size - 2 * m}" height="${size - 2 * m}" style="display:block;margin:${m}px">`);
  await page.screenshot({ path: new URL(`../public/icons/icon${size}.png`, import.meta.url).pathname, omitBackground: true });
}
await browser.close();
console.log('icons written to public/icons/');
