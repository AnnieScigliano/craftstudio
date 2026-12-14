"""EffectCraft builds for every overlay of an intent.

Each overlay becomes one EffectCraft project in <work>/ec/<id>/ (generated .jsx -> .ecproj) and one
render: a transparent PNG (static overlays, held as FilmCraft stills), a ProRes 4444 alpha .mov
(animated overlays) or an opaque .mp4 (end card). Builds are cached by a hash of their resolved
params + template source, so re-running the compiler only rebuilds what changed.

Templates: kit/effectcraft/templates (title, callout, lowerthird) with the kit's own resolution
(defaults.json <- identity <- style-spec <- overrides), and pipeline/templates (karaoke variant,
titlebox, tag, olivacard, endcard) with pipeline/templates/defaults.json.
"""
import hashlib
import importlib.util
import json
import os
import shutil

from .engines import REPO, PIPELINE
from . import intent as I

KIT_EC = os.path.join(REPO, "kit", "effectcraft")
PIPE_T = os.path.join(PIPELINE, "templates")

_spec = importlib.util.spec_from_file_location("kit_ec_build", os.path.join(KIT_EC, "build.py"))
kit = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(kit)

# overlay type -> (template file, template dir, comp name, kit param section or None, output kind)
TYPES = {
    "karaoke": ("karaoke.jsx", PIPE_T, "Karaoke", "karaoke", "alpha"),
    "title": ("title.jsx", os.path.join(KIT_EC, "templates"), "Title", "title", "alpha"),
    "label": ("callout.jsx", os.path.join(KIT_EC, "templates"), "Callout", "callout", "alpha"),
    "lowerthird": ("lowerthird.jsx", os.path.join(KIT_EC, "templates"), "LowerThird", "lowerThird", "alpha"),
    "titlebox": ("titlebox.jsx", PIPE_T, "TitleBox", None, "still"),
    "tag": ("tag.jsx", PIPE_T, "Tag", None, "still"),
    "oliva_card": ("olivacard.jsx", PIPE_T, "OlivaCard", None, "alpha"),
    "endcard": ("endcard.jsx", PIPE_T, "EndCard", None, "opaque"),
}
PIPE_DEFAULT_KEY = {"titlebox": "titlebox", "tag": "tag", "oliva_card": "olivacard", "endcard": "endcard"}


def _colors(d, colors):
    if isinstance(d, dict):
        return {k: _colors(v, colors) for k, v in d.items()}
    if isinstance(d, list):
        return [_colors(v, colors) for v in d]
    if isinstance(d, str) and d in colors:
        return colors[d]
    return d


def resolve_params(otype, overrides, duration, out_dir, spec_path=None):
    """Full P object for one build."""
    tmpl, tdir, comp, section, kind = TYPES[otype]
    tmp = os.path.join(out_dir, "overrides.json")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump({section: overrides} if section else {}, f, ensure_ascii=False)
    p = kit.resolve(section or "title", tmp, spec_path)
    os.remove(tmp)
    if section is None:
        base = I.load_json(os.path.join(PIPE_T, "defaults.json"))[PIPE_DEFAULT_KEY[otype]]
        p["o"] = _colors(kit.deep_merge(base, overrides), p["colors"])
    p["duration"] = round(duration, 4)
    p["out"] = {"dir": out_dir}
    return p, tmpl, tdir, comp, kind


def build(eng, otype, oid, overrides, duration, work, files=None, extra=None, spec_path=None, force=False):
    """Build + render one overlay. files: {name_in_project_dir: source path} copied next to the
    project (EffectCraft scripts can only read files in the project folder, upstream EC-7).
    extra: keys merged into P after resolution (e.g. karaoke groups). Returns the render path."""
    out_dir = os.path.join(work, "ec", oid)
    os.makedirs(out_dir, exist_ok=True)
    p, tmpl, tdir, comp, kind = resolve_params(otype, overrides, duration, out_dir, spec_path)
    p.update(extra or {})
    with open(os.path.join(KIT_EC, "templates", "lib.js"), encoding="utf-8") as f:
        lib = f.read()
    with open(os.path.join(tdir, tmpl), encoding="utf-8") as f:
        body = f.read()
    for name, src in (files or {}).items():
        dst = os.path.join(out_dir, name)
        if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
            shutil.copy2(src, dst)
    jsx_src = "var P = " + json.dumps(p, ensure_ascii=False) + ";\n" + lib + "\n" + body
    digest = hashlib.sha256((jsx_src + kind + json.dumps(eng.versions())).encode()).hexdigest()[:16]
    ext = {"still": ".png", "alpha": ".mov", "opaque": ".mp4"}[kind]
    render = os.path.join(out_dir, oid + ext)
    stamp = os.path.join(out_dir, "build.hash")
    if not force and os.path.exists(render) and os.path.exists(stamp) and open(stamp).read().strip() == digest:
        return {"path": render, "kind": kind, "cached": True, "hash": digest, "comp": comp}
    jsx = os.path.join(out_dir, os.path.splitext(tmpl)[0] + ".gen.jsx")
    with open(jsx, "w", encoding="utf-8") as f:
        f.write(jsx_src)
    with open(os.path.join(out_dir, "params.json"), "w", encoding="utf-8") as f:
        json.dump(p, f, ensure_ascii=False, indent=1)
    eng.ec_script(jsx)
    proj = os.path.join(out_dir, os.path.splitext(tmpl)[0] + ".ecproj")
    if kind == "still":
        eng.ec_render_still(proj, comp, render)
    elif kind == "alpha":
        eng.ec_render_alpha(proj, comp, render)
    else:
        eng.ec_render_opaque(proj, comp, render)
    for lock in os.listdir(out_dir):          # upstream EC-6: stale lock files after saves
        if lock.endswith(".ecproj.lock"):
            os.remove(os.path.join(out_dir, lock))
    with open(stamp, "w") as f:
        f.write(digest)
    return {"path": render, "kind": kind, "cached": False, "hash": digest, "comp": comp, "project": proj}


# ---------------------------------------------------------------------- karaoke groups
def karaoke_groups(tl, cap, spec_path=None, out_dir=None):
    """Word groups on the edited timeline, regrouped per block (no group straddles a cut) and
    clipped to the block end. Uses the kit's grouping rules (style-spec words/chars/hold)."""
    os.makedirs(out_dir, exist_ok=True)
    p, *_ = resolve_params("karaoke", cap.get("style", {}), 1, out_dir, spec_path)
    k = p["karaoke"]
    groups = []
    for b, words in tl.caption_words(cap["source"], cap.get("strip_trailing", ""), cap.get("emphasis", [])):
        if not words:
            continue
        gs = kit.group_words(words, k)
        it = iter(w for w in words if w["text"].strip())
        bend = (b["start"] + b["frames"]) / tl.fps
        for g in gs:
            for w in g["words"]:
                src = next(it)
                w["emph"] = src["emph"]
                if src.get("strip"):               # punctuation drives grouping, then leaves the display
                    w["text"] = w["text"].rstrip(src["strip"]) or w["text"]
                w["text"] = cap.get("replace", {}).get(w["text"], w["text"])
            g["end"] = round(min(g["end"], bend), 4)
            g["start"] = round(max(g["start"], b["start"] / tl.fps), 4)
            # frame-align the swaps (hard swaps land on frame boundaries)
            g["start"] = round(round(g["start"] * tl.fps) / tl.fps, 4)
            g["end"] = round(round(g["end"] * tl.fps) / tl.fps, 4)
            for w in g["words"]:
                w["start"] = round(round(w["start"] * tl.fps) / tl.fps, 4)
            g["block"] = b["id"]
            groups.append(g)
    groups = merge_short(groups, k)
    for i in range(len(groups) - 1):          # never overlap the next group
        groups[i]["end"] = min(groups[i]["end"], groups[i + 1]["start"])
    return [g for g in groups if g["end"] > g["start"]]


def merge_short(groups, k, min_s=0.35, max_words=4, slack_chars=4):
    """Fold groups shorter than style-spec captions.group_min_s into a neighbour in the same block
    (next first, else previous) when the result stays within words_per_group_max and maxChars+slack.
    ASR gaps otherwise leave 2-4 frame flashes ("y", "es")."""
    def chars(ws):
        return sum(len(w["text"]) for w in ws) + len(ws) - 1
    changed = True
    while changed:
        changed = False
        for i, g in enumerate(groups):
            if g["end"] - g["start"] >= min_s:
                continue
            for j in (i + 1, i - 1):
                if 0 <= j < len(groups) and groups[j]["block"] == g["block"]:
                    a, b = (g, groups[j]) if j > i else (groups[j], g)
                    ws = a["words"] + b["words"]
                    if len(ws) <= max_words and chars(ws) <= k["maxChars"] + slack_chars:
                        groups[min(i, j)] = {"words": ws, "start": a["start"], "end": b["end"], "block": g["block"]}
                        del groups[max(i, j)]
                        changed = True
                        break
            if changed:
                break
    return groups
