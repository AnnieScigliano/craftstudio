// Drive the page with headless Chromium and save small PNGs in screenshots/.
// Needs a running bridge (npm start). CHROMIUM=/path/to/chrome overrides the browser.
//
// 1. the room from the front, 2. an orbit, 3. a person razors at the playhead and selects a clip,
// 4. a daimon ripple-deletes it through /api/command, with a stale-revision refusal on the way.
import {chromium} from 'playwright-core';
import {mkdir} from 'node:fs/promises';

const base = process.env.BRIDGE_URL ?? 'http://127.0.0.1:8790/';
const out = new URL('../screenshots/', import.meta.url);
await mkdir(out, {recursive: true});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({viewport: {width: 1440, height: 900}});
page.on('console', message => { if (message.type() === 'error') console.error('[page]', message.text()); });
await page.goto(base);
await page.waitForFunction(() => window.craftstudio?.model?.tracks?.length > 0, null, {timeout: 20000});
await page.waitForTimeout(1500);

const shot = async name => {
  await page.waitForTimeout(700);
  await page.screenshot({path: new URL(name, out).pathname});
  console.error('saved screenshots/' + name);
};
const state = () => fetch(new URL('api/state', base)).then(response => response.json());
const command = body => fetch(new URL('api/command', base), {
  method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
}).then(async response => ({status: response.status, body: await response.json()}));

await page.evaluate(() => window.craftstudio.view('front'));
await shot('01-room-front.png');
await page.evaluate(() => window.craftstudio.view('orbit'));
await shot('02-room-orbit.png');
await page.evaluate(() => window.craftstudio.view('front'));

// A person: move the playhead, razor, lock A2, select the last V1 clip. Clicks go through the
// A2UI buttons (role and accessible name), as assistive technology would find them.
const before = await state();
await command({id: 'playhead.set', params: {frame: 560}, expectedRevision: before.revision, actor: 'setup'});
await page.getByRole('button', {name: /^Add Edit/}).click();
await page.waitForTimeout(600);
await page.getByRole('button', {name: /^Audio 2, unlocked/}).click();
await page.waitForTimeout(600);
const lastClip = (await state()).model.tracks.find(lane => lane.short === 'V1').clips.at(-1);
await page.getByRole('button', {name: `V1 ${lastClip.name} at ${lastClip.startTimecode}`}).click();
await page.waitForTimeout(800);
await shot('03-person-razor-select.png');

// A daimon: first with a stale revision (refused, 409), then with the current one.
const now = await state();
const stale = await command({id: 'edit.rippleDelete', params: {clips: now.model.selection.clips}, expectedRevision: now.revision - 1, actor: 'daimon:Oliva'});
const fresh = await command({id: 'edit.rippleDelete', params: {clips: now.model.selection.clips}, expectedRevision: now.revision, actor: 'daimon:Oliva'});
console.error('stale', stale.status, stale.body.message, '| fresh', fresh.status);
await page.waitForTimeout(800);
await page.evaluate(() => window.craftstudio.view('strip'));
await shot('04-daimon-ripple-delete-strip.png');
await page.evaluate(() => window.craftstudio.view('front'));
await shot('05-after-ripple-front.png');

const failures = await page.evaluate(() => window.craftstudio.failures);
const journal = (await state()).journal.map(entry => entry.line);
console.error(JSON.stringify({failures, journal}, null, 1));
await browser.close();
