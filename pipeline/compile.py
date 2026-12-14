#!/usr/bin/env python3
"""CraftStudio edit-intent compiler (pipeline v0.1).

  python3 pipeline/compile.py projects/<p>/intent.json --work DIR [--stage plan|ec|fc|export|all]
                              [--engine craft|ffmpeg] [--force] [--dry-run] [--manifest OUT.json]

Stages: plan  = timeline + caption groups + overlay list only (writes <work>/plan.json, no engines)
        ec    = plan + EffectCraft builds/renders (cached by params hash)
        fc    = ec + FilmCraft project/placements/effects (no export)
        export / all = fc + FilmCraft export + loudness QA + manifest
Engine `ffmpeg` runs the minimal FFmpeg fallback instead (pipeline/craftpipe/fallback.py).
Renders and media go to --work (outside the repo); only small previews belong in the repo.
"""
import argparse
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from craftpipe import intent as I, timeline as TL, ecbuild, fcplan, fallback  # noqa: E402
from craftpipe.engines import Engines, REPO  # noqa: E402


def measure_gains(eng, intent, tl, work):
    """Match voice and bed to the -16 LUFS reference used by v3 (levels in the intent are relative)."""
    ref = intent.get("audio", {}).get("reference_lufs", -16.0)
    out = {}
    src = intent["sources"][intent["audio"]["voice"]["source"]]["path"]
    ranges = [(r["src_in"], r["src_out"]) for b in tl.blocks for r in b["rs"]]
    flt = "".join(f"[0:a]atrim={a}:{z},asetpts=PTS-STARTPTS[s{i}];" for i, (a, z) in enumerate(ranges))
    flt += "".join(f"[s{i}]" for i in range(len(ranges))) + f"concat=n={len(ranges)}:v=0:a=1[o]"
    voice_wav = os.path.join(work, "qa", "voice-kept.wav")
    os.makedirs(os.path.dirname(voice_wav), exist_ok=True)
    if not os.path.exists(voice_wav):
        eng.ffmpeg_run(["-i", src, "-filter_complex", flt, "-map", "[o]", "-ac", "2", "-ar", "48000", voice_wav])
    lv = eng.loudness(voice_wav)
    out["voice_lufs"] = lv.get("integrated_lufs")
    out["voice_gain_db"] = round(ref - lv["integrated_lufs"], 2)
    bed = intent["audio"].get("bed")
    if bed:
        lb = eng.loudness(bed["path"])
        out["bed_lufs"] = lb.get("integrated_lufs")
        out["bed_gain_db"] = round(ref - lb["integrated_lufs"], 2)
    out["reference_lufs"] = ref
    return out


def build_overlays(eng, intent, tl, work, force=False, run=True):
    """EffectCraft builds -> placements [{id, path, f0, f1, track?}] and the end card render."""
    images = intent.get("images", {})
    placements, builds = [], {}
    total_s = tl.total / tl.fps

    def mk(otype, oid, params, dur, files=None, extra=None):
        if not run:
            return {"path": os.path.join(work, "ec", oid, oid + ".png"), "kind": "planned"}
        b = ecbuild.build(eng, otype, oid, params, dur, work, files=files, extra=extra, force=force)
        builds[oid] = b
        return b

    def img_files(params):
        files, prm = {}, dict(params)
        for key in ("avatar", "mark"):
            v = prm.get(key)
            if v and v in images:
                name = f"{key}.png"
                files[name] = images[v]["path"]
                prm[key] = name
        return prm, files

    # karaoke captions: one comp for the whole reel, V3
    cap = intent.get("captions")
    if cap:
        groups = ecbuild.karaoke_groups(tl, cap, out_dir=os.path.join(work, "ec", "captions"))
        with open(os.path.join(work, "caption-groups.json"), "w", encoding="utf-8") as f:
            json.dump(groups, f, ensure_ascii=False, indent=1)
        b = mk("karaoke", "captions", cap.get("style", {}), total_s, extra={"groups": groups})
        placements.append({"id": "captions", "path": b["path"], "f0": 0, "f1": tl.total, "track": 3})

    # hook title
    t = intent.get("title")
    if t:
        f0, f1 = tl.anchor(t["from"]), tl.anchor(t["to"])
        b = mk("title", "title", dict(t.get("params", {}), text=t["text"], holdSeconds=(f1 - f0) / tl.fps), (f1 - f0) / tl.fps)
        placements.append({"id": "title", "path": b["path"], "f0": f0, "f1": f1})

    for o in intent.get("overlays", []):
        prm, files = img_files(o.get("params", {}))
        spans = []
        if "on_visual" in o:
            spans = [(s["f0"], s["f1"]) for bl in tl.blocks for s in bl["shotf"] if s["visual"] == o["on_visual"]]
        else:
            f0 = tl.anchor(o["from"])
            f1 = f0 + round(o["duration"] * tl.fps) if "duration" in o else tl.anchor(o["to"])
            spans = [(f0, f1)]
        dur = max(f1 - f0 for f0, f1 in spans) / tl.fps
        if o["type"] == "label":
            n = len(prm.get("text", ""))
            prm.setdefault("typeHoldSeconds", round(max(0.3, dur - n / tl.fps), 3))
        elif o["type"] == "lowerthird":
            prm.setdefault("holdSeconds", round(dur - (10 + 6 + 8) / tl.fps, 3))
        b = mk(o["type"], o["id"], prm, dur, files=files)
        for f0, f1 in spans:
            placements.append({"id": o["id"], "path": b["path"], "f0": f0, "f1": f1, "static": b.get("kind") == "still"})

    endcard = None
    ec = intent.get("end_card")
    if ec:
        blk = tl.by_id[ec["block"]]
        prm, files = img_files(ec.get("params", {}))
        endcard = mk("endcard", "endcard", prm, blk["frames"] / tl.fps, files=files)
    return placements, endcard, builds


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("intent")
    ap.add_argument("--work", help="work dir (default: intent vars.work)")
    ap.add_argument("--stage", default="all", choices=["plan", "ec", "fc", "export", "all"])
    ap.add_argument("--engine", default="craft", choices=["craft", "ffmpeg"])
    ap.add_argument("--force", action="store_true", help="rebuild EffectCraft overlays even when cached")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--manifest", help="write the build manifest here (default <work>/build-manifest.json)")
    a = ap.parse_args()

    t_start = time.time()
    intent = I.load(a.intent)
    work = os.path.abspath(a.work or intent["vars"]["work"])
    os.makedirs(work, exist_ok=True)
    log = []
    eng = Engines(log=log, dry_run=a.dry_run)
    tl = TL.Timeline(intent)
    clips = tl.video_clips()
    jumps = tl.framing(clips)
    for sid, s in intent["sources"].items():
        s["_size"] = fcplan._media_size(eng, s["path"])
    for k, st in intent.get("stills", {}).items():
        st["_size"] = fcplan._media_size(eng, st["path"])

    if a.engine == "ffmpeg":
        out = fallback.render(eng, intent, tl, work)
        print(out)
        return

    run_ec = a.stage != "plan"
    placements, endcard, builds = build_overlays(eng, intent, tl, work, force=a.force, run=run_ec)
    for c in clips:
        if c["kind"] == "endcard":
            c["render"] = endcard["path"]
    plan = {"timeline": tl.summary(), "total_s": round(tl.total / tl.fps, 3), "jump_cuts": jumps,
            "clips": [{k: v for k, v in c.items() if k != "render"} for c in clips],
            "overlays": placements}
    with open(os.path.join(work, "plan.json"), "w", encoding="utf-8") as f:
        json.dump(plan, f, ensure_ascii=False, indent=1)
    if a.stage in ("plan", "ec"):
        print(os.path.join(work, "plan.json"))
        return

    measured = measure_gains(eng, intent, tl, work)
    fp = fcplan.FilmCraftPlan(eng, intent, tl, work)
    proj = fp.run(clips, placements, measured, do_export=a.stage in ("export", "all"))
    out = intent["export"]["path"]
    result = {"project": proj, "measured": measured, "fc": fp.report, "clips": clips, "overlays": placements,
              "jump_cuts": jumps, "ec_builds": builds, "commands": log, "elapsed_s": round(time.time() - t_start, 1),
              "engines": eng.versions(), "intent": intent["_path"], "validator": intent["_validator"]}
    if a.stage in ("export", "all") and os.path.exists(out):
        result["output"] = out
        result["loudness"] = eng.loudness(out)
        result["probe"] = eng.probe(out)
    with open(a.manifest or os.path.join(work, "build-manifest.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1, default=str)
    print(json.dumps({"output": result.get("output"), "loudness": result.get("loudness"), "elapsed_s": result["elapsed_s"]}))


if __name__ == "__main__":
    main()
