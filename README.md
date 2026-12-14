# CraftStudio

Open editing kit and pipeline for short creative-tech videos, built on
[FilmCraft](https://github.com/storytold/filmcraft) (timeline, ≈ Premiere) and
[EffectCraft](https://github.com/storytold/effectcraft) (motion graphics, ≈ After Effects)
by storytold. Made by Ani (AnnieScigliano) and Oliva, a daimon of AlterMundi's Daimon Matrix.

Everything here is driven headless through the CLI, the JSON control channel or MCP,
so a daimon and a human can edit the same timeline.

## Layout

| Path | What |
|---|---|
| `kit/references/` | Measured breakdowns of reference reels (cuts, captions, punch-ins, color, sound) |
| `kit/tokens/` | Our visual identity as design tokens (colors, type, motion) shared by every template |
| `kit/effectcraft/` | EffectCraft templates (`.jsx` generators → `.ecproj` / `.ectemplate`, Lottie export) |
| `kit/filmcraft/` | FilmCraft presets and command batches (sequence, captions, punch-ins, export) |
| `pipeline/` | Script with word timings → FilmCraft / EffectCraft commands, FFmpeg fallback |
| `a2ui/` | A2UI bridge prototype: FilmCraft / EffectCraft surfaces navigable in 3D (Proyección, Holodeck, mixed reality) |
| `upstream/` | Findings and drafts for issues and PRs to storytold's repos |
| `tools/` | Pinned install of the engines |

## Pinned engines

FilmCraft v0.21.1 and EffectCraft v0.26.0 (Linux x86_64 release tarballs). See `tools/install-engines.sh`.

## License

MIT OR Apache-2.0, the same as FilmCraft and EffectCraft.
