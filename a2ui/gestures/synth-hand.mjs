// A synthetic hand: MediaPipe-shaped landmarks generated from a script, for machines without a
// camera. It is NOT a recording and not tracker output. It feeds the same WiggleControl
// interpretation as a camera would, so the demo exercises the real gesture and action path, but the
// hand itself is made up. Every frame says so (`synthetic: true`).
import {fromPage} from './interpreter.mjs';

// A right hand, palm towards the camera, in metres (MediaPipe world-landmark layout, y down).
// Thumb-index gap open: about 92 mm.
const TEMPLATE = [
  [0.000, 0.080, 0.000],
  [-0.030, 0.064, -0.008], [-0.050, 0.044, -0.014], [-0.064, 0.024, -0.018], [-0.074, 0.004, -0.022],
  [-0.025, 0.000, -0.004], [-0.030, -0.035, -0.010], [-0.033, -0.058, -0.014], [-0.035, -0.078, -0.018],
  [-0.002, -0.004, -0.002], [-0.002, -0.044, -0.008], [-0.002, -0.069, -0.012], [-0.002, -0.090, -0.016],
  [0.020, 0.001, -0.002], [0.024, -0.034, -0.008], [0.026, -0.057, -0.012], [0.028, -0.075, -0.015],
  [0.038, 0.010, 0.000], [0.045, -0.015, -0.005], [0.050, -0.032, -0.008], [0.054, -0.047, -0.010],
];
const PALM = [(TEMPLATE[5][0] + TEMPLATE[17][0]) / 2, (TEMPLATE[5][1] + TEMPLATE[17][1]) / 2];
const IMAGE = {width: 1280, height: 720, pxPerM: 2300};
const CLOSED_GAP = 0.018;

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** World landmarks with the thumb and index tips drawn together by `pinch` (0 open, 1 closed). */
function posedWorld(pinch) {
  const world = TEMPLATE.map(p => [...p]);
  const tip4 = TEMPLATE[4];
  const tip8 = TEMPLATE[8];
  const middle = [(tip4[0] + tip8[0]) / 2, (tip4[1] + tip8[1]) / 2 - 0.004, (tip4[2] + tip8[2]) / 2 - 0.01];
  const open = Math.hypot(tip4[0] - tip8[0], tip4[1] - tip8[1], tip4[2] - tip8[2]);
  const keep = 1 - pinch * (1 - CLOSED_GAP / open);
  const pull = (index, amount) => {
    world[index] = world[index].map((value, axis) => middle[axis] + (value - middle[axis]) * amount);
  };
  pull(4, keep);
  pull(8, keep);
  pull(3, 1 - (1 - keep) * 0.45);
  pull(7, 1 - (1 - keep) * 0.45);
  return world;
}

/**
 * One frame: the hand whose WiggleControl cursor (knuckle midpoint, mirrored) sits at `cursor`, with
 * the given pinch and roll. Returns {image, world, confidence, synthetic}.
 */
export function syntheticHand({cursor, pinch = 0, roll = 0, random = Math.random}) {
  const world = posedWorld(pinch).map(p => p.map(v => v + (random() - 0.5) * 0.0012));
  const {width, height, pxPerM} = IMAGE;
  const centerX = (1 - cursor.x) * width;
  const centerY = cursor.y * height;
  const cos = Math.cos(roll);
  const sin = Math.sin(roll);
  const image = world.map(([x, y]) => {
    const dx = x - PALM[0];
    const dy = y - PALM[1];
    const jitter = () => (random() - 0.5) * 1.2;
    return [(centerX + (dx * cos - dy * sin) * pxPerM + jitter()) / width,
      (centerY + (dx * sin + dy * cos) * pxPerM + jitter()) / height];
  });
  return {image, world, confidence: 0.96, synthetic: true};
}

const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * A scripted performer. `script` is a list of steps; `locate(target)` returns the page point
 * {x, y} of a control (resolved when the step starts, as a person would look at it).
 *   {wait: ms} | {hide: ms} | {move: target, ms} | {tap: ms} | {drag: target, ms} | {swipe: 'left'|'right', ms}
 * Targets are control names (prefixes) or {x, y} page points. Returns {hand(timeMs), duration}.
 */
export function createPerformer(script, {locate, page, seed = 7}) {
  const random = mulberry32(seed);
  const timeline = [];
  let at = 0;
  for (const step of script) {
    const ms = step.ms ?? step.wait ?? step.hide ?? step.tap ?? 0;
    timeline.push({...step, start: at, end: at + ms});
    at += ms;
  }
  let position = {u: 0.92, v: 0.95};
  let from = position;
  let to = position;
  let current = -1;
  const toUV = target => {
    if (typeof target === 'object') return {u: target.x / page().width, v: target.y / page().height};
    const point = locate(target);
    return point ? {u: point.x / page().width, v: point.y / page().height} : position;
  };

  function hand(timeMs) {
    const index = timeline.findIndex(step => timeMs < step.end);
    const step = timeline[index === -1 ? timeline.length - 1 : index];
    if (index !== current) {
      current = index;
      from = position;
      if (step.move) to = toUV(step.move);
      else if (step.drag) to = toUV(step.drag);
      else if (step.swipe) to = {u: Math.min(0.95, Math.max(0.05, from.u + (step.swipe === 'left' ? -0.5 : 0.5))), v: from.v};
      else to = from;
    }
    const t = step.end > step.start ? Math.min(1, (timeMs - step.start) / (step.end - step.start)) : 1;
    const k = step.swipe ? t : ease(t);
    position = {u: from.u + (to.u - from.u) * k, v: from.v + (to.v - from.v) * k};
    if (step.hide !== undefined) return null;
    let pinch = 0;
    if (step.tap !== undefined) pinch = Math.sin(Math.PI * t) ** 0.35;
    if (step.drag) pinch = 1;
    if (step.grab) pinch = Math.min(1, t * 3);
    if (step.release) pinch = Math.max(0, 1 - t * 3);
    const sway = Math.sin(timeMs / 640) * 0.0012;
    const cursor = fromPage({u: position.u + sway, v: position.v + Math.cos(timeMs / 910) * 0.001});
    return syntheticHand({cursor, pinch, roll: 0.12 + Math.sin(timeMs / 1300) * 0.05, random});
  }

  return {hand, duration: at};
}
