# References: the shared grammar of three creative-tech reels

Milestone 1, part A. Three reference reels were measured frame by frame and turned into
`kit/tokens/style-spec.json`. That spec keeps the references' grammar and uses our palette and fonts
(`kit/tokens/identity.json`).

| Reel | File | Length | Language | Format |
|---|---|---|---|---|
| @vicarb0nato, cyber hairclip | [vicarb0nato.md](vicarb0nato.md) | 64.6 s | ES | build-with-me, voice-over, hands |
| @mewtru, digital camera pt. 2 | [mewtru.md](mewtru.md) | 46.1 s | EN | series build, voice-over, hands + face |
| @alexcandothat, Jarvis pt. 40 | [alexcandothat.md](alexcandothat.md) | 0–62 s of 178.7 s | EN | series vlog, talking head + B-roll |

`shots.json` holds the verified cut times and shot durations per reel (ids: DfaJ1QQgnKe = vicarb0nato,
DUrAE-akQLE = mewtru, DfTSc37NXJF = alexcandothat).

**How the numbers were obtained.** Cuts come from 30 fps colour-histogram and pixel-difference spikes;
every candidate was checked visually, and hand-held whips were rejected. Captions were measured by
tracking white and yellow text masks at 30 fps (timing, size, position, animation), plus native-res
crops to judge type. Zooms come from ORB similarity transforms between consecutive frames, with
suspected zooms checked by eye. Loudness is ffmpeg ebur128. Pauses, beat periodicity and transients
near cuts come from an STFT. Colour statistics come from 1 frame every 0.5 s. Scripts and raw media are
outside the repo, in `../work/scripts` and `../work/references` of the CraftStudio topic.

## The common grammar

What all three do (measured unless marked):

1. **The result comes in the first second, and the promise in the first two.** The finished object
   or the creator's face appears at t = 0; the first cut is at 1.0–2.1 s. The hook is 1–2 shots or a
   rapid recap (alex: 4 cuts in 3 s).
2. **The hook title is built word by word and leaves on the first cut.** Words arrive instantly every
   0.2–0.25 s (mewtru, vicarb0nato). The title is large (cap ≈ 5.5 % of H) and two-tone: plain words
   in one face, and the key noun in an accent face and colour (yellow script, pink pixel/serif).
   alex uses a TikTok-style colour box instead and keeps it for 6 s.
3. **Hard cuts only.** 87 verified cuts, zero flashes, whips, zoom transitions or dissolves. Energy
   comes from cut density, the performer and hand-held motion.
4. **Shot rhythm.** Average shot 1.5 / 2.1 / 2.5 s (3.9–6.5 cuts per 10 s). Build montages use jump
   cuts of 0.7–1.3 s from one fixed angle.
5. **Captions swap hard, with no pop.** None of the three scales or fades captions in (glyph boxes
   are constant from the first frame). The changes are *what* appears: typewriter at 1 char/frame
   (vic), word groups (mewtru) or a karaoke highlight (alex). Groups last 0.5–0.8 s and hold
   2–3 words. No emoji is used on screen.
6. **Dead air is removed.** The longest pause in any reel is 0.14–0.32 s. The voice is continuous.
7. **Voice only, loud.** Integrated loudness is −13.7 to −14.7 LUFS. No music bed could be detected
   in any of them (no beat periodicity; at most a faint floor ≈ 20 dB under the voice). No SFX on
   cuts or captions: transients near cuts are no more common than at random.
8. **Natural phone look.** Saturation 0.17–0.29, luma 0.39–0.48, slightly warm (R−B +9 to +16),
   with no visible grade or grain. The colour comes from the product and the room light.
9. **Punch-ins are rare.** One snap ×1.20 in 62 s (alex, used to hide a jump cut) and one smooth
   push-in of 1.0 → 1.43 over 2.1 s (mewtru reveal shot).
10. **The ending is the object in use, then a CTA that fits the series.** "stay tuned for part
    three" (4.2 s, same type as the title), a joke follow-CTA in the title box, or no CTA (vic's 7 s
    worn-result montage).

Narrative arc (observed in all three): result/promise → parts or context → making (with a fail → fix
beat in two of three) → "it works" reaction → result in use → CTA.

## Parameter ranges

| Parameter | vicarb0nato | mewtru | alexcandothat | Range |
|---|---|---|---|---|
| Cuts / 10 s | 6.5 | 4.55 | 3.87 | 3.9–6.5 |
| Mean / median shot (s) | 1.50 / 1.23 | 2.10 / 1.80 | 2.48 / 2.63 | 1.5–2.5 |
| First cut (s) | 1.03 | 2.10 | 1.00 | 1.0–2.1 |
| Caption mode | typewriter (hook + labels) | word groups | karaoke highlight | — |
| Caption font size (% H) | ≈3.2 | ≈2.1 | ≈3.6 | 2.1–3.6 |
| Caption centre y (%) | 41 | 78 | 68.5 | 41–78 |
| Caption case | lower | lower | UPPER | — |
| Words per group | line typed | 2–4 | 3 (mode) | 2–4 |
| Group on screen (s, median) | ≈1.0 | 0.53 | 0.77 | 0.5–1.0 |
| Caption stroke / box | none + sparkles | translucent dark box | 3–4 px black outline + shadow | — |
| Caption entrance | 1 char/frame | hard swap | hard swap | 0-frame pop |
| Title cap height (% H) | ≈5.6 | ≈5.5 | box text ≈2.6 | — |
| Title reveal | per word, 0.24 s | per word, 0.2 s | static box | — |
| Title on screen (s) | 1.2 | 2.1 | 6.0 | 1.2–6 |
| Punch-ins | 0 | 1 smooth push 1.43× / 2.1 s | 1 snap 1.20× | ≤1 per minute |
| Transitions | hard | hard | hard | 100 % hard |
| Integrated loudness (LUFS) | −14.7 | −14.1 | −13.7 | ≈ −14 |
| LRA (LU) | 5.4 | 2.4 | 6.3 | 2.4–6.3 |
| Longest pause (s) | 0.26 | 0.14 | 0.32 | < 0.35 |
| Music bed | none detected | none detected (faint floor) | none confirmed | — |
| SFX on cuts | none | none | none | — |
| Saturation / luma | 0.17 / 0.46 | 0.29 / 0.48 | 0.22 / 0.39 | — |
| Warmth R−B | +9 | +16 | +11 | +9…+16 |

## From their grammar to our identity (choices, not measurements)

- Captions use **Inter**, in bone #F4EEE2 with an ink #16120D outline. The karaoke highlight is
  **gold #C9A24E**, the accent role played by alex's yellow and mewtru's yellow script.
- The hook title uses **Cormorant Garamond** for the accent noun in gold or leaf, next to Inter Black
  for the plain words. This keeps the two-tone pairing of mewtru (condensed + script) and vic
  (pixel + serif italic).
- The series title/CTA box is ink at 85 % with bone text, replacing alex's #3694EE box. Sky #9CC7E6 is
  the secondary box option.
- Part labels are typed at 1 char/frame in Inter SemiBold uppercase, in place of vic's pixel font.
- Defaults are hard cuts, no SFX, no music bed and voice at −14 LUFS, as measured. Our own small
  departures are marked `"source": "chosen"` in the spec (e.g. true peak capped at −1 dBTP because
  the references clip).

## Open questions for Oliva and Ani

- Caption register: calm lowercase word groups at 78 % (mewtru, closer to Oliva's voice) or energetic
  karaoke caps at 68 % (alex)? The spec defaults to **karaoke, sentence case, y = 70 %, 3 words**, a
  middle ground. Both modes are parameterised.
- Should we add an optional soft music bed? No reference uses one, so it is off by default.
- Should Spanish-language reels cap at 16 chars per line? Spanish words run longer; this is chosen,
  not measured.
