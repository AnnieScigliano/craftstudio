// Drive the page in native mode (bridge/native.mjs) with headless Chromium: screenshots and a
// screen recording of a person and a daimon editing through FilmCraft's own A2UI surfaces.
//   OUT=/abs/dir node tools/native-demo.mjs      (needs `npm run start:native` running)
// Writes OUT/01-…png …, and OUT/native-demo.mp4 from a DevTools screencast encoded with the
// system ffmpeg (FFMPEG=/path overrides; no recording without one).
import {chromium} from 'playwright-core';
import {execFile} from 'node:child_process';
import {mkdir, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const base = process.env.BRIDGE_URL ?? 'http://127.0.0.1:8790/';
const out = process.env.OUT ?? new URL('../screenshots/native/', import.meta.url).pathname;
await mkdir(out, {recursive: true});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const size = {width: 1440, height: 900};
const context = await browser.newContext({viewport: size});
const page = await context.newPage();
// Screencast frames with their timestamps, for an ffmpeg concat list with real durations.
const framesDir = join(out, '.frames');
await rm(framesDir, {recursive: true, force: true});
await mkdir(framesDir, {recursive: true});
const frames = [];
const cdp = await context.newCDPSession(page);
cdp.on('Page.screencastFrame', async ({data, metadata, sessionId}) => {
  const file = join(framesDir, `${String(frames.length).padStart(5, '0')}.jpg`);
  frames.push({file, at: metadata.timestamp});
  await writeFile(file, Buffer.from(data, 'base64'));
  await cdp.send('Page.screencastFrameAck', {sessionId}).catch(() => {});
});
await cdp.send('Page.startScreencast', {format: 'jpeg', quality: 85, maxWidth: size.width, maxHeight: size.height});
page.on('console', message => { if (message.type() === 'error') console.error('[page]', message.text()); });
await page.goto(base);
await page.waitForFunction(() => window.craftstudio?.model?.tracks?.length > 0, null, {timeout: 20000});
await page.waitForTimeout(1500);

const log = [];
const shot = async (name, note) => {
  await page.waitForTimeout(900);
  await page.screenshot({path: join(out, name)});
  log.push(`${name}: ${note}`);
  console.error('saved', name);
};
const state = () => fetch(new URL('api/state', base)).then(response => response.json());
const command = body => fetch(new URL('api/command', base), {
  method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
}).then(async response => ({status: response.status, body: await response.json()}));

await page.evaluate(() => window.craftstudio.view('front'));
await shot('01-native-front.png', 'the room as it opens: timeline and palette read from a2ui://filmcraft/timeline and a2ui://filmcraft/commands');
await page.evaluate(() => window.craftstudio.view('orbit'));
await shot('02-native-orbit.png', 'the same surfaces after an orbit');
await page.evaluate(() => window.craftstudio.view('front'));

// A person, through the A2UI buttons found by role and accessible name: playhead, razor, lock A2, select.
const first = await state();
const v1 = first.model.tracks.find(lane => lane.short === 'V1');
const target = v1.clips.at(-1);
await command({id: 'playhead.set', params: {frame: Math.floor((target.startFrame + target.endFrame) / 2)}, expectedRevision: first.revision, actor: 'setup'});
await page.waitForTimeout(700);
await page.getByRole('button', {name: /^Add Edit/}).click();
await page.waitForTimeout(900);
const a2 = (await state()).model.tracks.find(lane => lane.short === 'A2');
if (a2) await page.getByRole('button', {name: `${a2.name}, unlocked`}).click();
await page.waitForTimeout(900);
const lastClip = (await state()).model.tracks.find(lane => lane.short === 'V1').clips.at(-1);
await page.getByRole('button', {name: `V1 ${lastClip.name} at ${lastClip.startTimecode}`}).click();
await page.waitForTimeout(900);
await shot('03-native-person-razor-select.png', 'a person pressed Add Edit, locked A2 and selected the new V1 clip; FilmCraft ran each through a2ui_action');

// A daimon: first with a stale revision (FilmCraft refuses it), then with the current one.
const now = await state();
const stale = await command({id: 'edit.rippleDelete', params: {clips: now.model.selection.clips}, expectedRevision: now.revision - 1, actor: 'daimon:Oliva'});
await page.waitForTimeout(900);
await shot('04-native-stale-refused.png', `a daimon sent Ripple Delete with revision ${now.revision - 1}; FilmCraft refused it (HTTP ${stale.status}) and the status line says why`);
const fresh = await command({id: 'edit.rippleDelete', params: {clips: now.model.selection.clips}, expectedRevision: now.revision, actor: 'daimon:Oliva'});
await page.waitForTimeout(900);
await page.evaluate(() => window.craftstudio.view('strip'));
await shot('05-native-daimon-ripple-strip.png', `then with the current revision ${now.revision} (HTTP ${fresh.status}): the 3D strip shows V1 shortened, A2 locked`);
await page.evaluate(() => window.craftstudio.view('front'));
await shot('06-native-after-front.png', 'the room after both actors');
await page.waitForTimeout(1200);

const failures = await page.evaluate(() => window.craftstudio.failures);
const journal = (await state()).journal.map(entry => entry.line);
await cdp.send('Page.stopScreencast').catch(() => {});
await context.close();
await browser.close();
if (frames.length > 1) {
  const list = frames.map((frame, i) => `file '${frame.file}'\nduration ${Math.max(0.02, ((frames[i + 1]?.at ?? frame.at + 1) - frame.at)).toFixed(3)}`).join('\n');
  await writeFile(join(framesDir, 'list.txt'), list + `\nfile '${frames.at(-1).file}'\n`);
  await new Promise((resolve, reject) => execFile(process.env.FFMPEG ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0',
    '-i', join(framesDir, 'list.txt'), '-vf', 'fps=25,scale=1440:-2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    join(out, 'native-demo.mp4')], error => (error ? reject(error) : resolve())));
  await rm(framesDir, {recursive: true, force: true});
}
const summary = {stale: {status: stale.status, message: stale.body.message}, fresh: {status: fresh.status, message: fresh.body.message}, failures, journal, shots: log};
await writeFile(join(out, 'native-demo.json'), JSON.stringify(summary, null, 1) + '\n');
console.error(JSON.stringify(summary, null, 1));
