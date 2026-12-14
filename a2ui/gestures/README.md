# Hand gestures for the A2UI room (WiggleControl)

Hand gestures drive the FilmCraft surfaces with the same A2UI actions a click produces. The
interpretation is a browser port of [WiggleControl](https://github.com/AlterMundi/WiggleControl)
(8ff1ae6), the tribe's camera-driven mouse: MediaPipe hand landmarks, a 3D thumb–index pinch that
closes at 45 mm and opens at 65 mm after a 40 ms confirmation, and a smoothed cursor at the knuckle
midpoint. `wiggle-core.mjs` cites the Rust file and line for each rule.

| Gesture | What it presses | A2UI action → FilmCraft |
|---|---|---|
| pinch tap on a button | that button | `runCommand`, `selectClip`, `toggleTrackLock` → `command_run` |
| pinch drag on the playhead slider | the slider, then "Move playhead" on release | `setPlayhead` → `playhead.set` |
| open-hand swipe left / right | Undo / Redo | `runCommand edit.undo` / `edit.redo` |

The interpreter presses the rendered A2UI controls; it never writes actions itself. So a gesture
carries the revision its surface showed, and goes through the same revision check, engine validation,
journal and undo as a click. The bridge is unchanged.

## Run it

```sh
npm run build && node bridge/server.mjs        # as usual
node gestures/prepare-assets.mjs               # only for camera/video: pinned MediaPipe assets into web/dist
```

Open the room with one of:

- `?gestures=camera`: webcam (or a headset camera exposed to the browser), MediaPipe Hand Landmarker
  in the page. `&delegate=CPU` if WebGL is unavailable.
- `?gestures=video&src=/path.webm`: the same tracker on a video file.
- `?gestures=replay&src=/take.jsonl`: replay frames saved with `wiggle.download()` from a live session.
- `?gestures=synthetic`: a scripted synthetic hand, labelled as such on screen. No camera needed.

`node --test gestures/` tests the pinch hysteresis and the synthetic hand. `record-demo.mjs` records
the synthetic take frame by frame; `check-tracker.mjs` smoke-tests the tracker on a video file.

## Where WiggleControl itself fits

- **Unmodified, as a virtual mouse.** WiggleControl's Rust runtime turns the pinch into OS button
  events and the hand into pointer motion (Linux virtual input today, Windows in progress). Run it
  in front of this page and the room needs no changes: its clicks reach the CSS3D panels like any
  mouse. It cannot add swipe-to-undo or scrub-commit, and it needs a desktop session.
- **Natively, as an A2UI action source.** This folder: the same rules in the page, so it runs where
  there is no OS mouse to drive (a Holodeck room, a WebXR headset, a mirror kiosk) and can map
  gestures to controls by meaning. A shared step would be to emit WiggleControl's observation stream
  (`docs/OBSERVATIONS.md`) from its provider and consume it here instead of re-tracking.

## Limits

Prototype. The cursor is mapped absolutely through a fixed reach box (WiggleControl uses calibrated
relative motion). Small targets (the 15 px track locks) are hard to hit with a real hand. Swipe
thresholds are guesses, not qualified with people. Only the first hand is used.
