# Diegetic 3D control sketches

Exploration of "spatial primitives" for A2UI: 3D bodies for A2UI components that keep A2UI semantics untouched.

- `scene.html`: three.js sketch of a film-studio theme. Lever → List scroll, paint pots → color ChoicePicker, moviola crank → playhead Slider, clapperboard → play toggle. A flat fallback and the 3D scene read/write the same data model. Needs `vendor/` with three r182 (`three.module.min.js`, `three.core.min.js`, `OrbitControls.js`) next to it.
- `img/*.svg`: sketches for track lock (latch), Add Edit (blade/splicer), undo/redo (history wheel), ChoicePicker (spools), Tabs (drawers), stale revision (seal), status (tally/ticket), Slider (fader).

Draft standard: three layers (A2UI semantics → spatial primitive → world theme), delivered as a per-surface sidecar so strict A2UI validators and flat renderers are unaffected. To be proposed in Proyección first.
