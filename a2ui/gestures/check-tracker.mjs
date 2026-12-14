// Smoke check of the real tracker path in headless Chromium: the page opens a video file with
// ?gestures=video, runs MediaPipe Hand Landmarker on it for a few seconds and reports how many
// frames had a hand, the pinch distances and the WiggleControl state. No camera needed.
//
//   BRIDGE_URL=http://127.0.0.1:8791/ node gestures/check-tracker.mjs /gestures-assets/check.webm [seconds]
import {chromium} from 'playwright-core';

const [src, seconds = '5'] = process.argv.slice(2);
const base = process.env.BRIDGE_URL ?? 'http://127.0.0.1:8790/';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({viewport: {width: 1280, height: 800}});
page.on('console', message => { if (message.type() === 'error') console.error('[page]', message.text()); });
await page.goto(`${base}?gestures=video&src=${encodeURIComponent(src)}&delegate=CPU&step=manual`);
await page.waitForFunction(() => window.wiggle, null, {timeout: 60000});
const report = await page.evaluate(async ms => {
  const start = performance.now();
  const rows = [];
  while (performance.now() - start < ms) {
    const t0 = performance.now();
    const result = window.wiggle.step(t0 - start);
    rows.push({ms: Math.round(performance.now() - t0), ...result});
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  const withHand = rows.filter(row => row.pinchM !== null);
  const mm = withHand.map(row => row.pinchM * 1000).sort((a, b) => a - b);
  return {frames: rows.length, withHand: withHand.length,
    pinchMm: mm.length ? {min: mm[0], median: mm[mm.length >> 1], max: mm.at(-1)} : null,
    held: rows.filter(row => row.held).length,
    detectMsMedian: rows.map(row => row.ms).sort((a, b) => a - b)[rows.length >> 1]};
}, Number(seconds) * 1000);
console.log(JSON.stringify(report));
await page.screenshot({path: process.env.SHOT ?? '/dev/null'}).catch(() => {});
await browser.close();
