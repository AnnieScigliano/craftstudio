// From WiggleControl hand state to A2UI controls.
//
// The interpreter never builds A2UI actions itself. It presses the same rendered A2UI controls a
// mouse would (buttons, the playhead slider), so Proyección emits exactly the action a click emits
// (`runCommand`, `selectClip`, `toggleTrackLock`, `setPlayhead`, each with the revision the surface
// showed) and the bridge maps it to the same `command_run`, with the same revision check, engine
// validation, journal and undo.
//
//   pinch tap   on a button          -> that button's action (select clip, Add Edit, Ripple Delete...)
//   pinch drag  on the playhead slider -> scrubs the slider; release presses "Move playhead"
//   swipe left  with an open hand    -> Undo (Cmd+Z), swipe right -> Redo

// The part of the camera image that maps onto the page. All landmarks must stay in view
// (landmarks.rs:58), so the reach box keeps the hand away from the image edges.
export const REACH = Object.freeze({x0: 0.2, x1: 0.8, y0: 0.33, y1: 0.72});

const SWIPE = Object.freeze({windowMs: 220, minSpan: 0.3, maxDrift: 0.12, cooldownMs: 900});
const TAP = Object.freeze({maxTravelPx: 48});

const clamp01 = value => Math.min(1, Math.max(0, value));
export const toPage = (cursor, reach = REACH) => ({
  u: clamp01((cursor.x - reach.x0) / (reach.x1 - reach.x0)),
  v: clamp01((cursor.y - reach.y0) / (reach.y1 - reach.y0)),
});
export const fromPage = ({u, v}, reach = REACH) => ({
  x: reach.x0 + u * (reach.x1 - reach.x0),
  y: reach.y0 + v * (reach.y1 - reach.y0),
});

export const describe = element => (element?.getAttribute?.('aria-label') || element?.labels?.[0]?.textContent
  || element?.textContent || '').replace(/\s+/g, ' ').trim();

/** The A2UI control (a button or the slider) under a page point, ignoring the gesture overlay. */
export function controlAt(x, y, root = document) {
  const hit = root.elementFromPoint(x, y);
  return hit?.closest?.('button:not([disabled]), input[type="range"]') ?? null;
}

/** A rendered A2UI button whose accessible name starts with `prefix`, in the timeline first. */
export function findButton(prefix, root = document) {
  const buttons = [...root.querySelectorAll('button')].filter(b => describe(b).startsWith(prefix));
  return buttons.find(b => !b.disabled) ?? null;
}

function scrubTo(slider, x) {
  const rect = slider.getBoundingClientRect();
  const min = Number(slider.min || 0);
  const max = Number(slider.max || 100);
  const value = Math.round(min + clamp01((x - rect.left) / rect.width) * (max - min));
  if (String(value) !== slider.value) {
    slider.value = String(value);
    slider.dispatchEvent(new Event('input', {bubbles: true, composed: true}));
  }
  return value;
}

export function createInterpreter({root = document, reach = REACH, onGesture = () => {}} = {}) {
  let press = null;     // {target, x, y, startMs, travel, scrub}
  let lastSwipeMs = -Infinity;
  const trail = [];     // recent open-hand page positions, for swipes

  function emit(kind, target, detail = {}) {
    const gesture = {kind, control: describe(target), ...detail};
    onGesture(gesture);
    return gesture;
  }

  function detectSwipe(timeMs, u, v) {
    trail.push({timeMs, u, v});
    while (trail.length && timeMs - trail[0].timeMs > SWIPE.windowMs) trail.shift();
    if (timeMs - lastSwipeMs < SWIPE.cooldownMs || trail.length < 3) return null;
    const first = trail[0];
    const du = u - first.u;
    const drift = Math.max(...trail.map(p => Math.abs(p.v - first.v)));
    if (Math.abs(du) < SWIPE.minSpan || drift > SWIPE.maxDrift) return null;
    lastSwipeMs = timeMs;
    trail.length = 0;
    return du < 0 ? 'left' : 'right';
  }

  /**
   * One frame of WiggleHand output. Returns what the overlay draws: {pointer, phase, hover, gesture}.
   */
  function step(timeMs, hand) {
    const width = root.documentElement.clientWidth;
    const height = root.documentElement.clientHeight;
    if (!hand.present || !hand.cursor) {
      if (press) emit('cancel', press.target, {reason: 'hand lost'});
      press = null;
      trail.length = 0;
      return {pointer: null, phase: 'absent', hover: null, gesture: null};
    }
    const {u, v} = toPage(hand.cursor, reach);
    const x = u * width;
    const y = v * height;
    const hover = controlAt(x, y, root);
    let gesture = null;

    if (hand.cancelled && press) {
      gesture = emit('cancel', press.target, {reason: 'hand not eligible'});
      press = null;
    } else if (hand.held && !press) {
      press = {target: hover, x, y, startMs: timeMs, travel: 0, scrub: hover?.type === 'range'};
      trail.length = 0;
      if (press.scrub) gesture = emit('scrub-start', hover, {frame: scrubTo(hover, x)});
    } else if (hand.held && press) {
      press.travel = Math.max(press.travel, Math.hypot(x - press.x, y - press.y));
      if (press.scrub) scrubTo(press.target, x);
    } else if (!hand.held && press) {
      const {target, scrub, travel} = press;
      press = null;
      if (scrub) {
        const go = findButton('Move the playhead', root);
        gesture = emit('scrub', target, {frame: Number(target.value), commit: describe(go)});
        go?.click();
      } else if (target && (travel <= TAP.maxTravelPx || controlAt(x, y, root) === target)) {
        gesture = emit('tap', target);
        target.click();
      } else if (target) {
        gesture = emit('cancel', target, {reason: 'released off the control'});
      }
    } else if (!hand.held && hand.eligible) {
      const swipe = detectSwipe(timeMs, u, v);
      if (swipe) {
        const button = findButton(swipe === 'left' ? 'Undo' : 'Redo', root);
        gesture = emit(`swipe-${swipe}`, button);
        button?.click();
      }
    }
    const phase = press ? (press.scrub ? 'scrub' : 'press') : hand.eligible ? 'hover' : 'ineligible';
    return {pointer: {x, y}, phase, hover: press?.target ?? hover, gesture};
  }

  return {step, get pressing() { return Boolean(press); }};
}
