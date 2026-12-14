# @vicarb0nato: "Build a cyber hairclip with me" (Spanish)

Source: https://www.instagram.com/reel/DfaJ1QQgnKe/ · 64.6 s · 1080×1920 · 30 fps · VP9/AAC.
Measured 2026-12-14 from the downloaded file. Raw media and frames live outside the repo, in
`work/references/` of the CraftStudio topic.

Labels used below: **[M]** means measured with a tool (ffmpeg, pixel masks, ORB, STFT). **[O]** means
observed by looking at frames. **[I]** means inferred or interpreted.

![overview 1 fps](img/vicarb0nato_overview_1fps.jpg)
![hook 5 fps](img/vicarb0nato_hook_5fps.jpg)
![type samples](img/vicarb0nato_type.jpg)

## Measured breakdown

| Aspect | Value | Evidence |
|---|---|---|
| Cuts | 42 hard cuts → 43 shots; **6.5 cuts / 10 s** | [M] 30 fps histogram + pixel-diff spikes, each pair checked visually; one false positive (63.70 s, expression change) dropped |
| Shot length | mean 1.50 s, median 1.23 s, p10 0.71 s, p90 2.50 s, max 4.30 s | [M] |
| Hook | 0–1.03 s: the finished hairclip worn in profile (result first). 1.03–2.27 s: talking to camera, holding a lav mic, with the title. First cut at 1.03 s; 2 cuts in the first 3 s | [M]/[O] |
| Structure | 0–2.3 result + promise → 2.3–9.8 parts flat-lay with labels (5 jump cuts) → 9.8–15.4 AI tool + code on laptop → 15.4–21.7 plug-in fails, face reaction (20.0–20.7) → 21.7–32 it lights up → 32.0–32.8 "wow" face → 32.8–38.7 code tweak → 38.7–57.6 assembly, 14 jump cuts from one overhead angle (0.7–2.7 s each) → 57.6–64.6 worn-result montage (7 s) | [M] cut times, [O] content |
| Cuts vs words | 24 % of cuts fall within 100 ms of a voice onset after a pause, against 10 % for random times. Weak tendency to cut at phrase starts | [M] |
| Spoken captions | **Hook only (0–2.27 s)**, then none. Typewriter reveal at **≈1 character per frame (30 chars/s)**: "acompañenme a" (13 chars) typed between 0.07 and 0.43 s; a new line starts at 1.00 s | [M] 30 fps mask track |
| Caption type | Lowercase thin rounded sans, plain white (#FCF7F5), no stroke, no box. x-height 33 px → font ≈ 62 px ≈ **3.2 % of H**. Line centre y ≈ **41 %**, left-ish start x = 170 px. Small ✦ sparkle glyphs float around the line | [M] size and colour, [O] style |
| Title | "Cyber / Hairclip": a pink (#F7B3D0) mix of pixel bitmap and italic serif in one word, 2 lines, cap height ≈ 105–110 px ≈ **5.6 % of H**, spanning y 31–59 %. **Word by word**: "Cyber" at 1.03 s, "Hairclip" at 1.27 s, both instant (no scale). Visible 1.03–2.27 s, ends on the cut | [M] |
| Part labels | 2.5–9.8 s: one label per object (LILYGO T-DISPLAY / CHIP ESP32, BATERÍA LIPO DE 3,7 V / Y 400-450 MAH, CINTA DE DOBLE CARA / DE ESPUMA, HAIR CLIP). Uppercase pixel font, white with a 1–2 px dark outline, 2 lines, cap ≈ 38 px ≈ **2.0 % of H**, top at y ≈ **31 %**, width ≈ 37–44 % of W. Typed per character too ("LILYGO T" partial at 2.5 s). Held 1.5–2.5 s, tied to the object on screen | [M] size, [O] behaviour |
| Punch-ins | No editorial punch-in found. The only snap scale jump (×1.27 at 24.53 s) is a cut to another angle. Scale ramps (×0.88–1.47 over 0.3 s) come from the hand-held phone | [M] ORB similarity per frame, [O] verified |
| Transitions | 100 % hard cuts; no flash, whip or dissolve (no single-frame luma spikes) | [M] |
| Overlays | Sparkles; no arrows, no PiP, no emoji on screen | [O] |
| Look | Saturation 0.17 (p10–p90 0.12–0.25), luma 0.46, contrast σ 0.25, warmth R−B +9 (0–255). Neutral grey-white desk, soft daylight, natural phone colour, no visible grade or grain. Pink (screen and title) is the only accent | [M] 130 frames |
| Sound | **−14.7 LUFS integrated**, LRA 5.4 LU, true peak +0.1 dBTP. Continuous voice-over, no pause longer than **0.26 s** (median pause 0.12 s; 16 % of frames below voice −25 dB). No beat periodicity (autocorrelation 0.05) and no sustained tonal lines in the gaps, so no music bed was detected. HF transients near cuts are no more common than at random (39 % vs 43 %), so no SFX on cuts | [M] ebur128, STFT |
| CTA / end | No verbal CTA. Ends on a 7 s worn-result montage and a smile. Credit "Idea @meshtimes" sits in the post text | [O] |

## What to copy

- **Result first, for under 1 s**, then the promise to camera with a big two-tone title, which appears word by word and leaves on the cut.
- **Typewriter at 1 char/frame** for the hook line and for part labels: fast enough to read as "techy" without slowing the line.
- **Object labels during the parts list**: uppercase, 2 lines, top third, one label per object, held while the object is shown.
- **Jump-cut assembly montage** from one fixed overhead angle, about 1–1.3 s per step.
- **A fail → fix → "it works" beat** with a reaction face cut in (0.7–0.8 s).
- **Dead air removed** (no pause over 0.3 s) and voice-over only, at about −14 LUFS.
- **End on the object in use** (≈7 s montage). The credit to the originator goes in the post text.
