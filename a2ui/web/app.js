// FilmCraft in 3D: the bridge's A2UI surfaces mounted with Proyección in a Three.js scene,
// plus a WebGL timeline strip drawn from the same data model. Drag empty space to orbit.
import {
  AmbientLight, BoxGeometry, Color, DirectionalLight, EdgesGeometry, GridHelper, Group, LineBasicMaterial,
  LineSegments, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createHttpLiveBinding, createProyeccion} from 'proyeccion';

const viewport = document.querySelector('#viewport');
const statusLine = document.querySelector('#connection-status');
const scene = new Scene();
scene.background = new Color(0x0f1517);
const camera = new PerspectiveCamera(45, 1, 0.05, 100);
camera.position.set(0.6, 0.6, 9.6);

const grid = new GridHelper(24, 48, 0x3c5a56, 0x22312f);
grid.position.y = -4.2;
scene.add(grid, new AmbientLight(0xffffff, 0.75));
const sun = new DirectionalLight(0xffffff, 1.6);
sun.position.set(3, 6, 5);
scene.add(sun);

let webgl;
try {
  webgl = new WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
  webgl.setPixelRatio(Math.min(devicePixelRatio, 2));
  viewport.append(webgl.domElement);
} catch {
  // Without WebGL the A2UI panels still work through CSS3D.
}
// Orbit only from empty space: the CSS3D panels sit above the canvas and keep their own input.
const controls = webgl ? new OrbitControls(camera, webgl.domElement) : null;
if (controls) {
  controls.target.set(0.4, -0.1, 0);
  controls.enableDamping = true;
  controls.addEventListener('change', draw);
}

// Where each A2UI surface sits in the room, and how wide its panel is (CSS pixels; 200 px = 1 m).
const placements = {
  'filmcraft.program': {width: 620, position: [0, 2.35, -0.8], rotation: [0, 0, 0]},
  'filmcraft.timeline': {width: 1180, position: [0, -0.35, 0], rotation: [-0.22, 0, 0]},
  'filmcraft.commands': {width: 420, position: [4.6, 0.55, 0.2], rotation: [0, -0.6, 0]},
};

function placeSurface(object, surfaceId) {
  const place = placements[surfaceId] ?? {width: 480, position: [-4.4, 0.5, 0.2], rotation: [0, 0.6, 0]};
  object.element.style.width = place.width + 'px';
  object.position.set(...place.position);
  object.rotation.set(...place.rotation);
}

// --- The WebGL strip: the same tracks and clips, as blocks you can walk around. ---
const strip = new Group();
strip.position.set(0, -2.75, 0.9);
strip.rotation.x = -0.18;
scene.add(strip);
const labelColors = {Iris: 0x8f7fd6, Mango: 0xe0a84a, Caribbean: 0x2fb3a0, Violet: 0xb07ad8, Rose: 0xd8789a,
  Forest: 0x5e9e55, Lavender: 0xb9a8e6, Cerulean: 0x4f9bd9, Yellow: 0xd6c64a, Tan: 0xc4a27c};
const STRIP_WIDTH = 7.2;
const LANE = 0.3;

// Lanes are stacked like shelves (video above audio) and stepped back in depth, so an orbit
// shows each track as its own layer.
function drawStrip(model) {
  strip.clear();
  if (!model?.tracks || !model.sequence) return;
  const total = Math.max(1, model.sequence.durationFrames);
  const lanes = model.tracks;
  const top = ((lanes.length - 1) / 2) * LANE;
  lanes.forEach((lane, index) => {
    const y = top - index * LANE;
    const z = -index * 0.12;
    const shelf = new Mesh(new BoxGeometry(STRIP_WIDTH + 0.2, 0.02, 0.36),
      new MeshStandardMaterial({color: lane.kind === 'video' ? 0x1f2d30 : 0x1c2a24, roughness: 0.9}));
    shelf.position.set(0, y - 0.12, z);
    strip.add(shelf);
    for (const clip of lane.clips) {
      const width = ((clip.endFrame - clip.startFrame) / total) * STRIP_WIDTH;
      const color = new Color(labelColors[clip.label] ?? 0x7f9c98);
      const block = new Mesh(new BoxGeometry(Math.max(0.01, width - 0.03), 0.2, 0.3),
        new MeshStandardMaterial({color, roughness: 0.55, emissive: clip.selected ? 0xffe9a8 : 0x000000,
          emissiveIntensity: clip.selected ? 0.6 : 0, transparent: lane.locked, opacity: lane.locked ? 0.35 : 1}));
      block.position.set(((clip.startFrame / total) - 0.5) * STRIP_WIDTH + width / 2, y, z);
      block.name = `clip ${clip.id}`;
      strip.add(block);
      if (clip.selected) {
        const outline = new LineSegments(new EdgesGeometry(block.geometry), new LineBasicMaterial({color: 0xfff3c4}));
        outline.position.copy(block.position);
        strip.add(outline);
      }
    }
  });
  const head = new Mesh(new BoxGeometry(0.02, lanes.length * LANE + 0.1, 0.05),
    new MeshStandardMaterial({color: 0xff5a4f, emissive: 0xff5a4f, emissiveIntensity: 0.7}));
  head.position.set(((model.playhead.frame / total) - 0.5) * STRIP_WIDTH, 0, 0.2);
  strip.add(head);
}

// Keep the latest timeline data model for the strip, from the same envelopes the panels receive.
let timelineModel;
function observe(envelope) {
  const created = envelope.createSurface;
  if (created?.surfaceId === 'filmcraft.timeline') timelineModel = structuredClone(created.dataModel);
  const update = envelope.updateDataModel;
  if (update?.surfaceId === 'filmcraft.timeline' && (update.path ?? '/') === '/') timelineModel = update.value;
  if (created || update) { drawStrip(timelineModel); draw(); }
}

const receipts = [];
const failures = [];
function reportError(error) {
  failures.push(error.message);
  console.error('A2UI:', error.message, error.code ?? '');
}
const binding = createHttpLiveBinding({
  streamUrl: `ws://${location.host}/a2ui`,
  actionUrl: '/a2ui/action',
  mount(send) {
    // Renderer errors (validation, integrity) travel as A2UI `error` messages; the HTTP action
    // endpoint takes actions only, so errors are reported here instead of being posted.
    const deliver = (envelope, metadata) => {
      if (envelope?.action) return send(envelope, metadata);
      reportError(new Error('renderer error: ' + JSON.stringify(envelope.error ?? envelope)));
    };
    const view = createProyeccion({parent: scene, viewport, placeSurface, send: deliver, onTransportError: reportError});
    view.render(camera);
    // Observe without changing what the projection receives.
    return {...view, receive(envelope, options) { observe(envelope); return view.receive(envelope, options); }};
  },
  onActionReceipt(receipt) {
    receipts.push(receipt);
    if (receipt.status === 409) statusLine.textContent = 'The timeline changed under you; showing the latest.';
  },
  onTransportError(error) {
    failures.push(error.message);
    statusLine.textContent = error.code === 'ACTION_OUTCOME_UNKNOWN'
      ? 'The bridge did not answer; the next update shows what happened.' : error.message;
  },
});
binding.connect();
statusLine.textContent = 'Connected to the FilmCraft bridge.';

function draw() {
  const {clientWidth: width, clientHeight: height} = viewport;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  webgl?.setSize(width, height);
  webgl?.render(scene, camera);
  binding.projection?.render(camera);
}

function loop() {
  controls?.update();
  draw();
  requestAnimationFrame(loop);
}
new ResizeObserver(draw).observe(viewport);
loop();

// For tests and screenshots: a view from a named angle.
const views = {
  front: [[0.6, 0.6, 9.6], [0.4, -0.1, 0]],
  orbit: [[-6.2, 2.6, 6.4], [0.3, 0.1, 0]],
  strip: [[5.2, -0.2, 8.4], [0, -2.6, 0.6]],
};
window.craftstudio = {
  binding, receipts, failures, scene,
  get model() { return timelineModel; },
  view(name) {
    const [position, target] = views[name] ?? views.front;
    camera.position.set(...position);
    controls?.target.set(...target);
    controls?.update();
    draw();
  },
};

// --- Optional hand-gesture input (../gestures/, WiggleControl). Off unless the URL has ?gestures=. ---
if (new URLSearchParams(location.search).has('gestures')) {
  import('../gestures/index.mjs').then(module => module.mountGestures(window.craftstudio)).catch(reportError);
}
