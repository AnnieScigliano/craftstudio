// Hand-gesture input for the FilmCraft A2UI room. Loaded by web/app.js only when the page URL has
// `?gestures=...`:
//
//   ?gestures=camera                 webcam or headset camera, MediaPipe Hand Landmarker in the page
//   ?gestures=video&src=/clip.mp4    the same tracker on a video file
//   ?gestures=replay&src=/take.jsonl recorded hand frames (from wiggle.download() in a live session)
//   ?gestures=synthetic              a scripted synthetic hand (no camera; says so on screen)
//   &step=manual                     do not run in real time; a test drives window.wiggle.step(ms)
//   &delegate=CPU                    tracker delegate (default GPU)
//
// Every frame goes through WiggleControl's interpretation (wiggle-core.mjs) and then presses the
// A2UI controls under the cursor (interpreter.mjs), so gestures produce the same A2UI actions,
// and the same FilmCraft command_run calls, as clicks.
import {WiggleHand} from './wiggle-core.mjs';
import {createInterpreter, describe, findButton} from './interpreter.mjs';
import {createOverlay} from './overlay.mjs';
import {createPerformer} from './synth-hand.mjs';
import {createTracker, openVideo} from './tracker.mjs';

// The synthetic take: scrub to a frame, razor, lock the music bed, select the new clip,
// ripple delete it, then swipe to undo.
export const DEMO_SCRIPT = [
  {hide: 600},
  {move: {x: 760, y: 900}, ms: 900},
  {move: 'slider-knob', ms: 1100},
  {grab: true, ms: 300},
  {drag: 'slider-frame-560', ms: 1700},
  {release: true, ms: 300},
  {wait: 700},
  {move: 'Add Edit', ms: 1100},
  {tap: 450},
  {wait: 700},
  {move: 'Audio 2, unlocked', ms: 1100},
  {tap: 450},
  {wait: 600},
  {move: 'last V1 clip', ms: 1100},
  {tap: 450},
  {wait: 600},
  {move: 'Ripple Delete', ms: 1100},
  {tap: 450},
  {wait: 1300},
  {move: {x: 1150, y: 860}, ms: 900},
  {wait: 300},
  {swipe: 'left', ms: 320},
  {wait: 2200},
];

function locateFor(root) {
  const center = element => {
    const rect = element.getBoundingClientRect();
    return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
  };
  return target => {
    const slider = root.querySelector('input[type="range"]');
    if (target === 'slider-knob' || target.startsWith('slider-frame-')) {
      if (!slider) return null;
      const rect = slider.getBoundingClientRect();
      const frame = target === 'slider-knob' ? Number(slider.value) : Number(target.slice('slider-frame-'.length));
      const share = (frame - Number(slider.min || 0)) / (Number(slider.max) - Number(slider.min || 0));
      return {x: rect.left + share * rect.width, y: rect.top + rect.height / 2};
    }
    if (target === 'last V1 clip') {
      const clips = [...root.querySelectorAll('button')].filter(b => describe(b).startsWith('V1 '));
      return clips.length ? center(clips.at(-1)) : null;
    }
    const button = findButton(target, root);
    return button ? center(button) : null;
  };
}

export async function mountGestures(app, {params = new URLSearchParams(location.search)} = {}) {
  const mode = params.get('gestures') || 'camera';
  const manual = params.get('step') === 'manual';
  const labels = {
    camera: 'Camera · MediaPipe Hand Landmarker (tasks-vision 1.1.1)',
    video: `Video file · MediaPipe Hand Landmarker (tasks-vision 1.1.1)`,
    replay: 'Replay of recorded hand frames',
    synthetic: 'Synthetic scripted hand · not a camera recording',
  };
  const overlay = createOverlay({sourceLabel: labels[mode] ?? mode});
  const hand = new WiggleHand();
  const interpreter = createInterpreter({onGesture: gesture => pending.push(gesture)});
  const pending = [];
  const recorded = [];
  let lastNote = null;

  // Show what each press became: the A2UI action the projection posted, and the bridge's answer.
  const push = app.receipts.push.bind(app.receipts);
  app.receipts.push = receipt => {
    const event = receipt.action?.event ?? receipt.action;
    if (lastNote && event?.name) {
      const context = {...(event.context ?? {})};
      delete context.revision;
      lastNote.lastChild.textContent = `A2UI action ${event.name} ${JSON.stringify(context)} · HTTP ${receipt.status}`;
    }
    return push(receipt);
  };

  let source;
  let video = null;
  if (mode === 'synthetic') {
    const page = () => ({width: document.documentElement.clientWidth, height: document.documentElement.clientHeight});
    const performer = createPerformer(DEMO_SCRIPT, {locate: locateFor(document), page});
    source = {hand: timeMs => performer.hand(timeMs), duration: performer.duration};
  } else if (mode === 'replay') {
    const lines = (await (await fetch(params.get('src'))).text()).split('\n').filter(Boolean).map(JSON.parse);
    source = {
      duration: lines.at(-1)?.t ?? 0,
      hand(timeMs) {
        let found = null;
        for (const line of lines) { if (line.t > timeMs) break; found = line; }
        return found?.hand ?? null;
      },
    };
  } else {
    video = await openVideo({src: mode === 'video' ? params.get('src') : null});
    const tracker = await createTracker({delegate: params.get('delegate') || 'GPU'});
    source = {hand: timeMs => tracker.detect(video, timeMs), duration: Infinity};
  }

  function step(timeMs) {
    const observed = source.hand(timeMs);
    // Keep the last ten minutes or so for wiggle.download().
    if (mode !== 'replay') { recorded.push({t: Math.round(timeMs), hand: observed}); if (recorded.length > 18000) recorded.shift(); }
    const state = hand.update(timeMs, observed);
    const view = interpreter.step(timeMs, state);
    overlay.update({hand: observed, state, view, video});
    for (const gesture of pending.splice(0)) {
      if (gesture.kind === 'scrub-start') continue;
      const what = gesture.kind === 'scrub' ? `slider to frame ${gesture.frame}, then ${gesture.commit}` : '';
      lastNote = overlay.note(gesture, what || (gesture.kind === 'cancel' ? gesture.reason : 'pressing…'));
    }
    return {held: state.held, pinchM: state.pinchM, phase: view.phase, gesture: view.gesture};
  }

  const api = {
    mode, step, duration: source.duration, recorded,
    /** The frames seen so far as JSON Lines, for ?gestures=replay. */
    download() {
      const blob = new Blob([recorded.map(line => JSON.stringify(line)).join('\n') + '\n'], {type: 'application/jsonl'});
      const link = Object.assign(document.createElement('a'), {href: URL.createObjectURL(blob), download: 'hand-take.jsonl'});
      link.click();
    },
  };
  window.wiggle = api;
  if (!manual) {
    const start = performance.now();
    const loop = () => { step(performance.now() - start); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  return api;
}
