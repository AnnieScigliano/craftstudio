// Record the gesture demo frame by frame: headless Chromium opens the room with
// ?gestures=<mode>&step=manual, advances the hand one frame at a time, lets each resulting A2UI action
// reach the bridge and come back, and saves a screenshot per frame. Encode the frames with FFmpeg.
//
//   BRIDGE_URL=http://127.0.0.1:8791/ node gestures/record-demo.mjs <frames-dir> [--every N] [--fps 30]
//
// Use a freshly started bridge (the take expects the demo project at revision 1).
import {chromium} from 'playwright-core';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const [dir, ...rest] = process.argv.slice(2);
const option = (name, fallback) => {
  const index = rest.indexOf(name);
  return index === -1 ? fallback : Number(rest[index + 1]);
};
const every = option('--every', 1);
const fps = option('--fps', 30);
const base = process.env.BRIDGE_URL ?? 'http://127.0.0.1:8790/';
const mode = process.env.GESTURE_MODE ?? 'synthetic';
await mkdir(dir, {recursive: true});

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({viewport: {width: 1920, height: 1080}});
page.on('console', message => { if (message.type() === 'error') console.error('[page]', message.text()); });
await page.goto(`${base}?gestures=${mode}&step=manual`);
await page.waitForFunction(() => window.craftstudio?.model?.tracks?.length > 0 && window.wiggle, null, {timeout: 30000});
await page.waitForTimeout(1500);

const duration = await page.evaluate(() => window.wiggle.duration);
const frames = Math.ceil((duration / 1000) * fps);
const events = [];
for (let index = 0; index < frames; index += 1) {
  const timeMs = (index * 1000) / fps;
  const receiptsBefore = await page.evaluate(() => window.craftstudio.receipts.length);
  const result = await page.evaluate(t => window.wiggle.step(t), timeMs);
  if (result.gesture) {
    events.push({timeMs: Math.round(timeMs), ...result.gesture});
    console.error(`${(timeMs / 1000).toFixed(2)}s ${result.gesture.kind} ${result.gesture.control}`);
    if (result.gesture.kind !== 'cancel' && result.gesture.kind !== 'scrub-start') {
      // Let the action reach the bridge, the engine answer, and the update come back over the socket.
      await page.waitForFunction(n => window.craftstudio.receipts.length > n, receiptsBefore, {timeout: 10000}).catch(() => {});
      await page.waitForTimeout(900);
    }
  }
  if (index % every === 0) {
    await page.screenshot({path: join(dir, `frame-${String(index).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92});
  }
}
const state = await (await fetch(new URL('api/state', base))).json();
const summary = {mode, fps, frames, events, journal: state.journal.map(entry => entry.line),
  receipts: await page.evaluate(() => window.craftstudio.receipts.map(r => ({status: r.status, action: r.action}))),
  failures: await page.evaluate(() => window.craftstudio.failures)};
await writeFile(join(dir, 'take.json'), JSON.stringify(summary, null, 1));
const recorded = await page.evaluate(() => window.wiggle.recorded.map(line => JSON.stringify(line)).join('\n'));
await writeFile(join(dir, 'hand-landmarks.jsonl'), recorded + '\n');
console.error(JSON.stringify({journal: summary.journal, failures: summary.failures}, null, 1));
await browser.close();
