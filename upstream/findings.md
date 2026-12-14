# Findings from using FilmCraft 0.21.1 and EffectCraft 0.26.0 headless

Collected while building the CraftStudio kit (2026-12-14). None has been filed yet. Upstream search ran on 2026-12-14 until the GitHub rate limit.

## EffectCraft 0.26.0
- **EC-1, bug (not found upstream).** On a shape layer that has content, `layer.property("Position"/"Scale"/"Opacity")` edits the shape group's transform, not the layer's. Repro: `script --eval` with `addShape`, add a group with a rectangle, then `s.property("Position").setValue([100,200])`. The layer stays at 540,960 and the group moves to 100,200. Related to #1348 (closed). Workaround: go through `ADBE Transform Group`.
- **EC-2, bug (partly #816).** Setting `font = "Inter-Bold"` stores the family as "Inter-Bold" with style "Regular", and that name goes into the Lottie font list. Unknown fonts fall back with no warning, and setting `fontFamily` is ignored. Workaround: `font="Inter"` plus `fontStyle="Bold"`.
- **EC-3, bug (open, #1063).** `ADBE Text Range Advanced` returns null; "Advanced" works.
- **EC-4, performance (related to #4301, #4267).** Directional Blur takes 2016 ms per frame, against 63 ms for Gaussian Blur, on a 300×1920 solid. With four streaks, a frame takes 41–48 s.
- **EC-5, docs.** `mcp --headless` and `--when-closed` are in `docs/agents.md`, but 0.26.0 rejects them.
- **EC-6.** `.X.ecproj.lock` files stay behind after `run --save`.
- **EC-7, feature.** Headless scripts can't read files outside the project folder, and no CLI flag allows it.
- **EC-8, minor.** Lottie scale keys are written with z = 0, and text-layer exports don't warn that the fonts are needed.

## FilmCraft 0.21.1
- **FC-1, docs.** The README and `docs/agents.md` give `mcp --headless`, which 0.21.1 rejects. Main accepts it (PR #5461), but 0.21.1 was cut from a hotfix branch. The issue and patch are drafted.
- **FC-2.** `effects.setParam` takes `time` in timeline ticks, but `setKeyframe`/`setInterpolation` take `mediaTime` in source ticks. Passing timeline time to them gives "no keyframe at that time", and `describe` doesn't say which kind of time each takes.
- **FC-3.** `sequence.inspect` returns values as Rust debug strings (`"Vec2(Vec2 { x: 540.0, … })"`) and keyframes only as a count.
- **FC-4, docs.** Caption `size` is in pixels at 1080 lines and is scaled to the frame, but `describe` doesn't say so: 92 renders at about 163 px on 1920.
- **FC-5.** True peak can only be set through nested `settings`; there is no flat key.
- **FC-6, A2UI prototype.** Headless sessions have no playback command. Dotted automation ids need mapping to become A2UI identifiers.

Confirmed working: EffectCraft ProRes 4444 alpha composites correctly in FilmCraft, and the export preset's −14 LUFS normalisation is accurate.
