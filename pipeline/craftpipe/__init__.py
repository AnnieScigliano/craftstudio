"""CraftStudio pipeline v0.1 (milestone 2 -> 3): edit intent -> EffectCraft builds + FilmCraft plan.

  intent.py     load + validate an edit intent (pipeline/schema/edit-intent.schema.json)
  timeline.py   frame-exact edited timeline, word anchors, jump cuts, caption words
  ecbuild.py    EffectCraft overlay builds (kit + pipeline templates)
  fcplan.py     FilmCraft plan: structure / effects+audio / export batches (replayable JSONL)
  fallback.py   FFmpeg fallback path (minimal)
  compare.py    side-by-side and contact sheet
  qa.py         caption timing / dead-air check against the rendered audio
  manifest.py   project manifest (sources, credits, engines, commands, loudness, notes)
  engines.py    the engine adapter (pinned versions in pipeline/engines.json)
"""
