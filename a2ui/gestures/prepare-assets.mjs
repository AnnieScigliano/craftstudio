// Put the pinned MediaPipe assets next to the built page (web/dist/gestures-assets/), checked
// against WiggleControl's lock (packaging/provider-assets.lock.json at 8ff1ae6). Needed only for
// ?gestures=camera|video; the synthetic and replay modes need nothing.
//
//   node gestures/prepare-assets.mjs                 download from npm + Google storage (once, cached)
//   WIGGLE_ASSETS=/dir node gestures/prepare-assets.mjs   copy from a local folder with the same files
//
// Run it after `npm run build` (the build does not remove it).
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const PACKAGE = {url: 'https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.1.1.tgz'};
const FILES = {
  'vision_bundle.js': {from: 'vision_bundle.mjs', tgz: 'package/vision_bundle.mjs',
    sha256: 'a84921e02321e582484c1f8126d344b5f33b791fa09c640a52e20ee8632068f1'},
  'vision_wasm_internal.js': {from: 'vision_wasm_internal.js', tgz: 'package/wasm/vision_wasm_internal.js',
    sha256: '6522286aa32dd93eff17c3da002b0649516f87abfec7a80b5bfe5c9625caa5f8'},
  'vision_wasm_internal.wasm': {from: 'vision_wasm_internal.wasm', tgz: 'package/wasm/vision_wasm_internal.wasm',
    sha256: '0e101a010e262ef8e78f22e3c95b60a9705fd06962753c9acd6356d9fb56b7bd'},
  'hand_landmarker.task': {from: 'hand_landmarker.task',
    url: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
    sha256: 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'},
};

const out = new URL('../web/dist/gestures-assets/', import.meta.url).pathname;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
await mkdir(out, {recursive: true});

let unpacked = null;
async function fromNetwork(entry) {
  if (entry.url) return Buffer.from(await (await fetch(entry.url)).arrayBuffer());
  if (!unpacked) {
    unpacked = await mkdtemp(join(tmpdir(), 'tasks-vision-'));
    const archive = join(unpacked, 'package.tgz');
    await writeFile(archive, Buffer.from(await (await fetch(PACKAGE.url)).arrayBuffer()));
    execFileSync('tar', ['-xzf', archive, '-C', unpacked]);
  }
  return readFile(join(unpacked, entry.tgz));
}

for (const [name, entry] of Object.entries(FILES)) {
  const target = join(out, name);
  if (existsSync(target) && sha(await readFile(target)) === entry.sha256) continue;
  const bytes = process.env.WIGGLE_ASSETS
    ? await readFile(join(process.env.WIGGLE_ASSETS, entry.from)) : await fromNetwork(entry);
  if (sha(bytes) !== entry.sha256) throw new Error(`${name}: SHA-256 does not match WiggleControl's lock`);
  await writeFile(target, bytes);
  console.error(`gestures-assets/${name} ok`);
}
console.error(`MediaPipe assets ready in ${out}`);
