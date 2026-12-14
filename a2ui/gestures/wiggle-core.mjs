// WiggleControl's hand interpretation, ported to the browser.
//
// Source: https://github.com/AlterMundi/WiggleControl at 8ff1ae6 (Rust). This file keeps the same
// rules and constants so a gesture means the same thing here as on the Linux/Pi mouse:
//
//   - pinch metric: 3D distance between MediaPipe world landmarks 4 (thumb tip) and 8 (index tip),
//     in metres                                               src/landmarks.rs:49 world_pinch_distance_m
//   - hysteresis: closes at 45 mm, opens at 65 mm (the selected provider profile)
//                                                           src/provider.rs:288, docs/QUALIFICATION.md:1030-1050
//   - a close must hold for 40 ms (confirm_us) and the hand must have been open since the last
//     release (armed)                                         src/lib.rs:348, PinchTrack::observe src/lib.rs:368
//   - minimum hand confidence 0.7                             src/lib.rs:343
//   - a hand is eligible when all landmarks are in view and the index (or two other fingers) is
//     extended: tip farther from the wrist than 1.05 x its PIP joint   src/landmarks.rs:78-85
//   - the cursor is the midpoint of the index and pinky knuckles (5, 17), mirrored in x
//                                                           src/landmarks.rs:86-108
//   - exponential smoothing with a 30 ms time constant        src/lib.rs:352, src/lib.rs:699-714
//
// What differs: WiggleControl emits relative mouse motion (Event::Move dx/dy) and button events to
// the OS. Here the smoothed cursor is mapped absolutely onto the page through a reach box, and the
// pinch becomes a press on whatever A2UI control is under it (see interpreter.mjs).

export const WIGGLE = Object.freeze({
  source: 'AlterMundi/WiggleControl@8ff1ae6',
  closeM: 0.045,
  openM: 0.065,
  confirmMs: 40,
  minConfidence: 0.7,
  smoothingMs: 30,
  extendedFactor: 1.05,
});

const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] ?? 0) - (b[2] ?? 0));

/** landmarks.rs:49, the pinch metric in metres. */
export const worldPinchDistance = world => dist3(world[4], world[8]);

/**
 * landmarks.rs:63-118 for one detected hand. `image` holds 21 normalized [x, y] points (MediaPipe
 * `landmarks`), `world` 21 [x, y, z] in metres (`worldLandmarks`). Returns the observation fields the
 * engine needs.
 */
export function observeHand({image, world, confidence = 1}, {width = 1, height = 1} = {}) {
  const px = image.map(([x, y]) => [x * width, y * height]);
  const inView = image.every(([x, y]) => x >= 0 && y >= 0 && x < 1 && y < 1);
  const extended = (tip, pip) => dist2(px[0], px[tip]) > dist2(px[0], px[pip]) * WIGGLE.extendedFactor;
  const others = [[12, 10], [16, 14], [20, 18]].filter(([tip, pip]) => extended(tip, pip)).length;
  const eligible = inView && (extended(8, 6) || others >= 2);
  const center = [(image[5][0] + image[17][0]) / 2, (image[5][1] + image[17][1]) / 2];
  return {
    confidence,
    eligible,
    cursor: {x: Math.min(1, Math.max(0, 1 - center[0])), y: Math.min(1, Math.max(0, center[1]))},
    pinchM: worldPinchDistance(world),
  };
}

/** PinchTrack::observe, src/lib.rs:368-410 (release confirmation is opt-in there and off here). */
export class PinchTrack {
  armed = false;
  held = false;
  candidate = null;

  observe(timeMs, distance, close = WIGGLE.closeM, open = WIGGLE.openM) {
    if (distance >= open) {
      this.held = false;
      this.armed = true;
      this.candidate = null;
      return this.held;
    }
    if (distance <= close && this.armed && !this.held) {
      this.candidate ??= timeMs;
      if (timeMs - this.candidate >= WIGGLE.confirmMs) {
        this.held = true;
        this.candidate = null;
      }
    } else if (!this.held) {
      this.candidate = null;
    }
    return this.held;
  }

  reset() { this.armed = false; this.held = false; this.candidate = null; }
}

/**
 * One hand, frame by frame: eligibility, smoothed cursor and pinch state, as WiggleControl's Engine
 * does for its primary hand. Returns {present, eligible, cursor, pinchM, held, changed}.
 */
export class WiggleHand {
  pinch = new PinchTrack();
  cursor = null;
  lastMs = null;

  update(timeMs, hand) {
    const wasHeld = this.pinch.held;
    if (!hand || hand.confidence < WIGGLE.minConfidence) {
      // A lost hand releases (WiggleControl cancels on stale/missing observations).
      this.pinch.reset();
      this.cursor = null;
      this.lastMs = timeMs;
      return {present: false, eligible: false, cursor: null, pinchM: null, held: false, changed: wasHeld, cancelled: wasHeld};
    }
    const observation = observeHand(hand);
    const dt = this.lastMs === null ? Infinity : Math.max(0, timeMs - this.lastMs);
    const alpha = WIGGLE.smoothingMs === 0 ? 1 : 1 - Math.exp(-dt / WIGGLE.smoothingMs);
    this.cursor = this.cursor
      ? {x: this.cursor.x + alpha * (observation.cursor.x - this.cursor.x),
        y: this.cursor.y + alpha * (observation.cursor.y - this.cursor.y)}
      : observation.cursor;
    this.lastMs = timeMs;
    // Engine::observe (src/lib.rs:661-672): an ineligible hand cancels any press.
    if (!observation.eligible) this.pinch.reset();
    const held = observation.eligible ? this.pinch.observe(timeMs, observation.pinchM) : false;
    return {present: true, eligible: observation.eligible, cursor: this.cursor, pinchM: observation.pinchM,
      held, changed: held !== wasHeld, cancelled: wasHeld && !observation.eligible};
  }
}
