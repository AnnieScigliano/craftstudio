#!/usr/bin/env python3
"""Build a FilmCraft reel from an edit plan, headless, with the CraftStudio presets.

  fcbatch.py plan.json --work DIR [--dry-run]

The plan (see examples/test-plan.json) lists media, V1 clips, punch-ins, whoosh-zoom cuts,
EffectCraft alpha overlays (V2/V3), optional fallback captions, and the export. FilmCraft returns
clip ids only when a command runs, so the build runs in two phases (structure, then effects and
export) and writes every executed batch as JSON Lines into DIR (`01-structure.jsonl`,
`02-effects.jsonl`) so the exact edit can be replayed with `filmcraft-cli run`.

Time domains (FilmCraft 0.21.1): effects.setParam `time` is timeline ticks, while
effects.setKeyframe / effects.setInterpolation `mediaTime` is source-media ticks
(timeline - clip start + source in). 254,016,000,000 ticks per second.
"""
import argparse
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PRESETS = os.path.join(HERE, "presets")
TPS = 254_016_000_000
FC = os.environ.get("FILMCRAFT_CLI",
                    os.path.expanduser("~/.local/opt/craft/filmcraft-0.21.1-linux-x86_64/bin/filmcraft-cli"))
MEM = os.environ.get("CRAFT_MEMORY_MAX", "3G")


def ticks(seconds):
    return int(round(seconds * TPS))


def preset(name):
    with open(os.path.join(PRESETS, name), encoding="utf-8") as f:
        return json.load(f)


def run_batch(steps, path, project, save_as=None, data_dir=None, dry=False):
    with open(path, "w", encoding="utf-8") as f:
        for s in steps:
            f.write(json.dumps({"id": s[0], "params": s[1]}, ensure_ascii=False) + "\n")
    cmd = [FC, "--compact"]
    if data_dir:
        cmd += ["--data-dir", data_dir]
    if project and os.path.exists(project) and not save_as:
        cmd += ["--project", project, "--save"]
    cmd += ["run", path]
    if save_as:
        cmd += ["--save-as", save_as]
    print("+", " ".join(cmd), file=sys.stderr)
    if dry:
        return []
    env = dict(os.environ)
    rd = f"/run/user/{os.getuid()}"
    if "XDG_RUNTIME_DIR" not in env and os.path.isdir(rd):
        env["XDG_RUNTIME_DIR"] = rd
    r = subprocess.run(["systemd-run", "--user", "--scope", "--quiet", "-p", f"MemoryMax={MEM}", "--"] + cmd,
                       capture_output=True, text=True, env=env, timeout=1800)
    results = []
    for line in r.stdout.splitlines():
        line = line.strip()
        if line.startswith("{"):
            results.append(json.loads(line))
    bad = [x for x in results if not x.get("ok")]
    if r.returncode != 0 or bad:
        print(r.stdout[-3000:], r.stderr[-3000:], file=sys.stderr)
        raise SystemExit(f"FilmCraft batch failed: {path}")
    return results


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("plan")
    ap.add_argument("--work", required=True)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    with open(a.plan, encoding="utf-8") as f:
        plan = json.load(f)
    base = os.path.dirname(os.path.abspath(a.plan))
    work = os.path.abspath(a.work)
    os.makedirs(work, exist_ok=True)
    data_dir = os.path.join(work, "filmcraft-data")
    os.makedirs(data_dir, exist_ok=True)
    proj = os.path.join(work, plan.get("project", "reel") + ".fcproj")
    fps = plan.get("fps", 30)

    def p(path):
        return path if os.path.isabs(path) else os.path.normpath(os.path.join(base, path))

    # ---- phase 1: project, media, sequence, placements -------------------------------------
    media = plan["media"]                          # {key: path}
    keys = list(media)
    seq = preset("sequence-vertical-30.json")
    steps = [("file.newProject", {"name": plan.get("project", "reel")}),
             ("file.import", {"paths": [p(media[k]) for k in keys]}),
             (seq["command"], dict(seq["params"], name=plan.get("sequence", "reel")))]
    placements = []                                 # (kind, spec)
    for c in plan["clips"]:
        prm = {"item": None, "track": c.get("track", "V1"), "seconds": c["at"], "insert": False}
        if "in" in c:
            prm["sourceIn"] = {"seconds": c["in"]}
        if "duration" in c:
            prm["duration"] = {"seconds": c["duration"]}
        placements.append(("clip", c, prm))
    for o in plan.get("overlays", []):
        prm = {"item": None, "track": o.get("track", "V2"), "seconds": o["at"], "insert": False, "audio": False}
        if "duration" in o:
            prm["duration"] = {"seconds": o["duration"]}
        placements.append(("overlay", o, prm))
    step_idx = {}
    for kind, spec, prm in placements:
        prm["item"] = "__ITEM__" + spec["media"]
        step_idx[id(spec)] = len(steps)
        steps.append(("timeline.place", prm))
    # resolve item ids: file.import returns items in the order given
    if a.dry_run:
        item_ids = {k: i + 1 for i, k in enumerate(keys)}
    else:
        imp = run_batch(steps[:2], os.path.join(work, "00-import.jsonl"), None, save_as=proj, dry=False)
        item_ids = dict(zip(keys, imp[1]["result"]["items"]))
    for s in steps:
        if s[0] == "timeline.place":
            s[1]["item"] = item_ids[s[1]["item"].replace("__ITEM__", "")]
    res = run_batch(steps, os.path.join(work, "01-structure.jsonl"), None, save_as=proj, data_dir=data_dir, dry=a.dry_run)
    clip_of = {}
    for kind, spec, prm in placements:
        r = res[step_idx[id(spec)]] if res else {"result": {"clips": [0]}}
        clip_of[id(spec)] = r["result"]["clips"][0]  # the video clip (a linked audio clip follows)

    # ---- phase 2: punch-ins, whoosh zooms, captions, export --------------------------------
    steps = []
    exp = preset("export-reel.json")
    steps.append((exp["command"], exp["params"]))
    pin = preset("punch-in.json")

    def clip_spec(i):
        return plan["clips"][i]

    def media_t(c, t):
        return ticks(t - c["at"] + c.get("in", 0.0))

    def scale_keys(c, cid, ks, eases):
        """ks: [(timeline seconds, value)], eases: {index: (interp, inInfluence)}"""
        for t, v in ks:
            steps.append(("effects.setParam", {"clip": cid, "effect": "motion", "param": "scale", "value": v,
                                               "time": ticks(t), "keyframe": True}))
        for i, (interp, infl) in eases.items():
            t = ks[i][0]
            if interp:
                steps.append(("effects.setInterpolation", {"clip": cid, "effect": "motion", "param": "scale",
                                                           "mediaTime": media_t(c, t), "interpolation": interp}))
            if infl is not None:
                steps.append(("effects.setKeyframe", {"clip": cid, "effect": "motion", "param": "scale",
                                                      "mediaTime": media_t(c, t), "inInfluence": infl}))

    def clip_end(c):
        return c["at"] + c.get("duration", 1e9)

    for pi in plan.get("punchIns", []):
        c = clip_spec(pi["clip"])
        cid = clip_of[id(c)]
        s = pi.get("scale", pin["scale"])
        fi, fo = pi.get("inFrames", pin["inFrames"]), pi.get("outFrames", pin["outFrames"])
        t0, t1 = pi["at"], pi.get("until", clip_end(c))
        if t0 <= c["at"] + 1e-6 and t1 >= clip_end(c) - 1e-6:
            # whole clip punched (the jump-cut case): a static scale, no keyframes
            steps.append(("effects.setParam", {"clip": cid, "effect": "motion", "param": "scale", "value": s}))
            continue
        if fi == 0:
            ks = [(max(c["at"], t0 - 1 / fps), 100), (t0, s)]
            eases = {0: ("hold", None), 1: ("hold", None)}
        else:
            ks = [(t0, 100), (t0 + fi / fps, s)]
            eases = {0: ("easeOut", None), 1: (None, pin["inInfluence"])}
        if t1 < clip_end(c) - 1e-6:
            ks.append((t1 - 1 / fps if fo == 0 else t1, s))
            ks.append((t1 if fo == 0 else t1 + fo / fps, 100))
            eases[len(ks) - 2] = ("hold" if fo == 0 else "easeOut", None)
        scale_keys(c, cid, ks, eases)

    for pu in plan.get("pushIns", []):
        c = clip_spec(pu["clip"])
        sp = pin["slowPush"]
        t0, t1 = pu.get("at", c["at"]), pu.get("until", clip_end(c) - 1 / fps)
        scale_keys(c, clip_of[id(c)], [(t0, pu.get("from", sp["from"])), (t1, pu.get("to", sp["to"]))],
                   {0: (sp["interpolation"], None)})

    wz = preset("whoosh-zoom.json")
    for cut in plan.get("whooshCuts", []):
        a_, b_ = clip_spec(cut["from"]), clip_spec(cut["to"])
        half = wz["frames"] / 2 / fps
        t = cut["at"]
        scale_keys(a_, clip_of[id(a_)], [(t - half, 100), (t - 1 / fps, wz["zoomOut"])], {0: ("easeIn", None)})
        scale_keys(b_, clip_of[id(b_)], [(t, wz["zoomIn"]), (t + half, 100)], {0: ("easeOut", None)})

    cap = plan.get("captions")
    if cap:
        cs = preset("caption-style.json")
        steps.append(("captions.newTrack", cs["newTrack"]))
        steps.append(("captions.setStyle", dict(cs["style"], track="C1", **cap.get("style", {}))))
        for g in cap["groups"]:
            steps.append(("captions.add", {"track": "C1", "text": g["text"], "seconds": g["start"],
                                           "durationSeconds": round(g["end"] - g["start"], 3)}))
    ex = plan["export"]
    steps.append(("file.exportMedia", {"path": p(ex["path"]) if not os.path.isabs(ex["path"]) else ex["path"],
                                       "preset": exp["params"]["name"], "burnCaptions": bool(cap), "wait": True}))
    run_batch(steps, os.path.join(work, "02-effects.jsonl"), proj, data_dir=data_dir, dry=a.dry_run)
    print(proj)


if __name__ == "__main__":
    main()
