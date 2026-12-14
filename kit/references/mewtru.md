# @mewtru: "I'm making my own digital camera, part two"

Source: https://www.instagram.com/reel/DUrAE-akQLE/ · 46.1 s · 1080×1920 · 30 fps · VP9/AAC.
Labels: **[M]** measured, **[O]** observed in frames, **[I]** inferred.

![overview 1 fps](img/mewtru_overview_1fps.jpg)
![hook 5 fps](img/mewtru_hook_5fps.jpg)
![type samples](img/mewtru_type.jpg)

## Measured breakdown

| Aspect | Value | Evidence |
|---|---|---|
| Cuts | 21 hard cuts → 22 shots; **4.55 cuts / 10 s** | [M] each pair checked visually |
| Shot length | mean 2.10 s, median 1.80 s, p10 1.14 s, p90 3.32 s, max 4.6 s | [M] |
| Hook | One 2.1 s shot: face plus the finished pink flower camera pushed toward the lens, title built word by word, "part two" at 1.63 s. First cut at 2.10 s | [M]/[O] |
| Structure | 0–2.1 hook → 2.1–8.4 overnight print reveal in the printer → 8.4–21.9 holding the case, dremel, magnets ("you live and you learn") → 21.9–24.5 case done → 24.5–28.5 flashing CircuitPython → 28.5–41.9 breadboard, gallery view working, small fix → 41.9–46.1 CTA | [M]/[O] |
| Cuts vs words | 52 % of cuts land within 100 ms of a caption change, against 35 % for random times. **Cuts tend to fall on phrase boundaries** | [M] |
| Spoken captions | **Word groups, hard swap, no animation** (glyph height and width constant from the first frame). Group on screen median **0.53 s** (p10 0.30, p90 0.87); 81 groups in 46 s; 2–4 words ("so i left my print", "running last night", "i just love") | [M] 30 fps mask track |
| Caption type | Geometric bold sans (Poppins Bold-like), **all lowercase**, white (#F9FAFD). Ascender-to-descender 39 px → font ≈ 40 px ≈ **2.1 % of H** (small). Centre y ≈ **78 %**. A faint translucent dark rounded box sits behind each group (≈25–35 % black, inferred from the crop); no stroke. Median group width 255 px (24 % of W) | [M] size/pos, [O]/[I] box |
| Title | "I'm making / my own" in a heavy condensed grotesque (Anton-like), white, line height ≈ 141 px incl. descender (cap ≈ 100–110 px ≈ **5.5 % of H**), plus "digital camera" in a yellow (#F1C612) brush script overlapping the bottom of line 2. Block spans y 17–33 %. **Word-by-word reveal at 0.2 s per word** (I'm 0.0, making 0.2, my 0.4, own 0.6, then "digital camera" as one unit at 0.93 s), each instant. Ends on the cut at 2.1 s | [M] |
| Punch-ins | No snap punch-in. One smooth push-in on the printer shot: cumulative scale **1.00 → 1.43 over 2.1 s**, ease-in (slow start, then faster). Camera move or digital zoom cannot be told apart (no strong parallax cue) | [M] ORB, [I] cause |
| Transitions | 100 % hard cuts, no flashes | [M] |
| Overlays | None apart from text; no emoji, arrows or PiP | [O] |
| Look | Saturation 0.29 (0.21–0.36), luma 0.48, contrast σ 0.23, warmth R−B +16. Warm daylight, cream/pastel product, purple LED desk light in the electronics shots. Brightest and most saturated of the three, with no visible grade or grain | [M]/[O] |
| Sound | **−14.1 LUFS integrated**, LRA **2.4 LU** (very compressed), true peak −0.9 dBTP. Wall-to-wall voice-over: only 2 % of frames are below voice −25 dB, longest pause **0.14 s**. No beat periodicity and no SFX on cuts (48 % vs 43 % random). A faint floor about 20 dB under the voice can be seen in the gaps, maybe a very low bed or room tone; it is not separable | [M], [I] floor |
| CTA / end | 41.9–46.1 s (4.2 s): overlay "stay tuned for / **part three**" (same condensed and yellow-script pair as the title, y 38–46 %) while the voice says "make sure you follow for part three". Series format: "part two" in the hook and "part three" in the CTA | [M]/[O] |

## What to copy

- **Series grammar**: the part number is in the hook title and the next part in the CTA, in the same type pair, so the open and the close echo each other.
- **Two-tone title**: a heavy sans for the plain words and an accent script in the accent colour for the object noun. Built at 0.2 s per word, gone on the first cut (≈2 s).
- **Small, calm captions**: lowercase, ≈2 % of H, low on the frame (78 %), on a soft translucent box, swapping every ≈0.5 s with no pop.
- **Cut on phrase boundaries**, at ≈2 s per shot.
- **No dead air at all**, with voice compressed tight (LRA ≈ 2.4 LU).
- **One slow push-in** on the reveal shot (≈1.0 → 1.4 over 2 s).
