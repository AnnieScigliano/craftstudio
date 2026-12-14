"""Project manifest: sources + per-asset credits, engines, render commands, loudness, QA, notes.

  python3 -m craftpipe.manifest INTENT BUILD_MANIFEST.json --out projects/<p>/manifest.json [--extra extra.json]

Paths under the intent's vars are written back as ${var} so the manifest stays portable.
"""
import argparse
import hashlib
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from craftpipe import intent as I  # noqa: E402
from craftpipe.engines import REPO  # noqa: E402


def sha16(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def portable(s, vars_):
    if not isinstance(s, str):
        return s
    for k in sorted(vars_, key=lambda k: -len(vars_[k])):
        s = s.replace(vars_[k], "${" + k + "}")
    return s.replace(REPO + "/", "").replace(os.path.expanduser("~"), "~")


def build(intent_path, build_manifest, extra=None):
    it = I.load(intent_path)
    raw_vars = {k: I._expand(v, {**it["vars"]}) for k, v in it["vars"].items()}
    b = I.load_json(build_manifest)
    P = lambda s: portable(s, raw_vars)
    sources = []
    for sid, s in it["sources"].items():
        sources.append({"id": sid, "kind": s["kind"], "path": P(s["path"]), "sha256_16": sha16(s["path"]),
                        "credit": s.get("credit"), "words": P(s.get("words"))})
    for sid, s in it.get("stills", {}).items():
        sources.append({"id": sid, "kind": "still", "path": P(s["path"]), "sha256_16": sha16(s["path"]), "credit": s.get("credit")})
    for sid, s in it.get("images", {}).items():
        sources.append({"id": sid, "kind": "image", "path": P(s["path"]), "sha256_16": sha16(s["path"]), "credit": s.get("credit")})
    bed = it.get("audio", {}).get("bed")
    if bed:
        sources.append({"id": "bed", "kind": "audio", "path": P(bed["path"]), "sha256_16": sha16(bed["path"]), "credit": bed.get("credit")})
    out = b.get("output")
    m = {
        "id": it["id"], "version": it.get("version"),
        "intent": P(it["_path"]),
        "output": {"path": P(out), "sha256_16": sha16(out) if out and os.path.exists(out) else None,
                   "duration_s": float(b.get("probe", {}).get("format", {}).get("duration", 0) or 0),
                   "frame": it["frame"]},
        "engines": b.get("engines"),
        "engine_paths": "pipeline/engines.json",
        "sources": sources,
        "loudness": b.get("loudness"),
        "audio_levels": b.get("measured"),
        "jump_cuts_punched": b.get("jump_cuts"),
        "effectcraft_builds": {k: {"render": P(v["path"]), "kind": v["kind"], "hash": v["hash"]} for k, v in b.get("ec_builds", {}).items()},
        "filmcraft": {"project": P(b.get("project")), "batches": [P(x) for x in b.get("fc", {}).get("batches", [])],
                      "bed_envelope_db": b.get("fc", {}).get("bed_envelope")},
        "render_commands": {
            "pipeline": f"python3 pipeline/compile.py {P(it['_path'])} --stage all",
            "engine_calls": [P(c) for c in b.get("commands", []) if "--eval" not in c][:200],
        },
        "decisions": it.get("decisions", []),
    }
    if extra:
        m.update(extra)
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("intent"); ap.add_argument("build_manifest"); ap.add_argument("--out", required=True)
    ap.add_argument("--extra", help="JSON merged at top level (qa, comparison, notes)")
    a = ap.parse_args()
    extra = I.load_json(a.extra) if a.extra else None
    m = build(a.intent, a.build_manifest, extra)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(m, f, ensure_ascii=False, indent=1)
    print(a.out)


if __name__ == "__main__":
    main()
