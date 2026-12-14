# CraftStudio style kit

The kit keeps the grammar measured in three reference reels (`references/`) and dresses it in our identity (`tokens/identity.json`).
`tokens/style-spec.json` holds every numeric parameter, each marked measured, derived or chosen. Templates read it automatically.

## Default grammar (measured)

- The hook shows the object or a face at 0 s; the title builds word by word every 0.2 s, two-tone (Inter Bold plus a Cormorant italic accent word in gold), and leaves on the first cut.
- All cuts are hard cuts. Shots average 1.5–2.5 s, and dead air is cut to under about 0.3 s.
- Captions (Ani's default, 2026-12-14): uppercase Inter SemiBold in bone, groups of up to 3 words, each word typed on as it is spoken, 70 % from the top. The karaoke highlight (active word in gold) stays as a variant: `captions.mode = "karaoke_word"`.
- A punch-in is a rare 1.20× snap that hides a jump cut.
- No music bed and no SFX by default. Loudness is −14 LUFS / −1 dBTP.

Optional variants: pop-in captions, the kinetic title panel, the pill sticker, the flash/whoosh transition, the slow push-in.

## EffectCraft (`effectcraft/`)

```
python3 effectcraft/build.py <template|all> --out DIR --render --lottie --template-export [--params p.json]
```
Templates: `karaoke` (from word timings), `title`, `titlepanel`, `callout` (typed label or `style:"pill"`), `lowerthird` ("Oliva · daimon"), `endcard`, `transition`.
Each build produces `.jsx` → `.ecproj`, an alpha `.mov` (ProRes 4444) or `.mp4`, Lottie JSON and, where it applies, an `.ectemplate`. Lottie players need the fonts.

## FilmCraft (`filmcraft/`)

```
python3 filmcraft/fcbatch.py filmcraft/examples/test-plan.json --work DIR
```
This runs a plan in two phases and saves the replayable `.jsonl` command batches.
Presets: the vertical 1080×1920 30 fps sequence, the export (H.264 CRF 18, −14 LUFS), caption-track style (a fallback to EffectCraft karaoke), punch-in, whoosh-zoom, and EffectCraft alpha renders on V2/V3.

Fonts: put Inter and Cormorant Garamond in `~/.local/share/fonts/`. EffectCraft's bundled Inter only goes up to Bold.
