#!/usr/bin/env python3
"""CraftStudio EffectCraft template generator.

Resolves one params object (defaults.json <- kit/tokens/identity.json <- kit/tokens/style-spec.json
<- --params JSON), prepends it with templates/lib.js to templates/<name>.jsx, runs it with
`effectcraft-cli script`, and optionally renders a preview, an alpha master and a Lottie export.

  build.py karaoke --words examples/words.json --out DIR --render --lottie
  build.py title --params my.json --out DIR --render
  build.py all --out DIR --render --lottie

Every render runs under `systemd-run --user --scope -p MemoryMax=3G` (shared VM).
"""
import argparse
import copy
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.path.dirname(HERE)
TEMPLATES = ["karaoke", "title", "titlepanel", "callout", "lowerthird", "endcard", "transition"]
PARAM_KEY = {"karaoke": "karaoke", "title": "title", "titlepanel": "titlePanel", "callout": "callout",
             "lowerthird": "lowerThird", "endcard": "endCard", "transition": "transition"}
EC = os.environ.get("EFFECTCRAFT_CLI",
                    os.path.expanduser("~/.local/opt/craft/effectcraft-0.26.0-linux-x86_64/bin/effectcraft-cli"))
MEM = os.environ.get("CRAFT_MEMORY_MAX", "3G")


def deep_merge(base, over):
    out = copy.deepcopy(base)
    for k, v in (over or {}).items():
        if k.startswith("$"):
            continue
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = copy.deepcopy(v)
    return out


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _v(node, *path, default=None):
    """Read a style-spec leaf: {value, resolved?, ...} -> resolved if present, else value."""
    for k in path:
        if not isinstance(node, dict) or k not in node:
            return default
        node = node[k]
    if isinstance(node, dict) and ("value" in node or "resolved" in node):
        return node.get("resolved", node.get("value"))
    return node


def spec_overrides(spec, frame_w=1080):
    """Map kit/tokens/style-spec.json (v0.1 schema: every leaf is {value, source, ...}) onto template
    params. Returns (overrides, list of spec keys used)."""
    o, used = {"karaoke": {}, "title": {}, "callout": {}, "endCard": {}, "transition": {}, "punchIn": {}}, []
    if not spec:
        return {}, used
    px = frame_w / 1080.0

    def take(dst_sect, dst_key, val, key):
        if val is not None:
            o[dst_sect][dst_key] = val
            used.append(key)

    c = spec.get("captions", {})
    fs = _v(c, "font_size_pct_h")
    take("karaoke", "fontSizeFrac", fs / 100 if fs else None, "captions.font_size_pct_h")
    case = _v(c, "case")
    take("karaoke", "case", case, "captions.case")
    mode = _v(c, "mode")
    if mode in ("typewriter", "karaoke_word"):
        take("karaoke", "mode", "typewriter" if mode == "typewriter" else "karaoke", "captions.mode")
        if mode == "typewriter":
            take("karaoke", "font", "Inter/SemiBold", "captions.font_weight")
    for k, d in (("fill_color", "fill"), ("highlight_color", "highlight"), ("stroke_color", "stroke")):
        take("karaoke", d, _v(c, k), "captions." + k)
    st = _v(c, "stroke_px_at_1080w")
    if st is not None and fs:
        # spec = visible outline; EffectCraft strokes are centred and drawn behind the fill -> 2x
        size = fs / 100 * 1920
        take("karaoke", "strokeWidthFrac", round(2 * st * px / size, 4), "captions.stroke_px_at_1080w")
    sh = _v(c, "shadow")
    if isinstance(sh, dict) and fs:
        size = fs / 100 * 1920
        take("karaoke", "shadow", {"enabled": True, "opacity": round(sh.get("opacity", 0.45) * 100),
                                   "distanceFrac": round(sh.get("offset_px", [0, 3])[1] * px / size, 4),
                                   "softnessFrac": round(sh.get("blur_px", 8) * px / size, 4)}, "captions.shadow")
    y = _v(c, "y_pct")
    take("karaoke", "yFrac", y / 100 if y else None, "captions.y_pct")
    sx = _v(c, "safe_x_pct")
    take("karaoke", "maxWidthFrac", 1 - 2 * sx / 100 if sx is not None else None, "captions.safe_x_pct")
    take("karaoke", "maxWords", _v(c, "words_per_group"), "captions.words_per_group")
    take("karaoke", "maxChars", _v(c, "max_chars"), "captions.max_chars")
    take("karaoke", "leadFrames", _v(c, "lead_frames"), "captions.lead_frames")
    take("karaoke", "groupMaxSeconds", _v(c, "group_max_s"), "captions.group_max_s")
    pf = _v(c, "pop_in_frames")
    if pf is not None:
        take("karaoke", "pop", pf > 0, "captions.pop_in_frames")
    if _v(c, "highlight_mode") == "color_active_word":
        take("karaoke", "activeScale", 100, "captions.highlight_mode")

    t = spec.get("title", {})
    take("title", "wordInterval", _v(t, "word_interval_s"), "title.word_interval_s")
    ch = _v(t, "cap_height_pct_h")
    take("title", "capHeightFrac", ch / 100 if ch else None, "title.cap_height_pct_h")
    by = _v(t, "block_y_pct")
    if isinstance(by, list):
        take("title", "yFrac", (by[0] + by[1]) / 200, "title.block_y_pct")
    af = t.get("accent_font", {})
    if af:
        take("title", "accentColor", P_COLORS_REF(af.get("color")), "title.accent_font.color")
        take("title", "accentItalic", af.get("style") == "italic", "title.accent_font.style")
    hs = _v(spec, "rhythm", "hook_s")
    take("title", "holdSeconds", hs, "rhythm.hook_s")

    lb = spec.get("labels", {})
    lch = _v(lb, "cap_height_pct_h")
    take("callout", "typeCapHeightFrac", lch / 100 if lch else None, "labels.cap_height_pct_h")
    ly = _v(lb, "y_top_pct")
    take("callout", "typeYFrac", ly / 100 if ly else None, "labels.y_top_pct")
    ow = _v(lb, "outline_px_at_1080w")
    take("callout", "typeOutlinePx", ow * px if ow is not None else None, "labels.outline_px_at_1080w")
    take("callout", "typeHoldSeconds", _v(lb, "hold_s"), "labels.hold_s")
    if _v(spec, "stickers", "enabled") is False:
        take("callout", "style", "typewriter", "stickers.enabled")

    take("endCard", "seconds", _v(spec, "cta", "duration_s"), "cta.duration_s")

    pi = spec.get("punch_in", {})
    sc = _v(pi, "scale")
    take("punchIn", "scale", round(sc * 100) if sc else None, "punch_in.scale")
    take("punchIn", "inFrames", _v(pi, "in_frames"), "punch_in.in_frames")
    return {k: v for k, v in o.items() if v}, used


def P_COLORS_REF(v):
    """'$identity.color.gold' -> 'gold' (resolved later against identity.json)."""
    if isinstance(v, str) and v.startswith("$identity.color."):
        return v.split(".")[-1]
    return v


def resolve(template, params_path=None, spec_path=None):
    p = load(os.path.join(HERE, "defaults.json"))
    tok = load(os.path.join(KIT, "tokens", "identity.json"))
    p["colors"] = tok["color"]
    p["frame"] = deep_merge(p["frame"], tok.get("frame", {}))
    spec_path = spec_path or os.path.join(KIT, "tokens", "style-spec.json")
    used = []
    if os.path.exists(spec_path):
        ov, used = spec_overrides(load(spec_path))
        p = deep_merge(p, ov)
    if params_path:
        p = deep_merge(p, load(params_path))
    p["_styleSpec"] = {"path": spec_path if os.path.exists(spec_path) else None, "used": used}
    # colour names -> hex
    def col(v):
        return p["colors"].get(v, v) if isinstance(v, str) else v
    for sect in PARAM_KEY.values():
        s = p.get(sect, {})
        for key, val in list(s.items()):
            if isinstance(val, str) and val in p["colors"]:
                s[key] = col(val)
            elif isinstance(val, dict):
                for k2, v2 in val.items():
                    if isinstance(v2, str) and v2 in p["colors"]:
                        val[k2] = col(v2)
    return p


WEAK = set(k.strip() for k in (
    "a,al,de,del,el,la,los,las,lo,un,una,y,o,e,u,en,con,por,para,que,mi,tu,su,se,me,te,no,"
    "the,a,an,of,to,in,on,and,or,my,your,is,it,for,with").split(","))


def group_words(words, k):
    """Split [{text,start,end}] into caption groups of <= maxWords / maxChars, breaking on sentence
    punctuation and on pauses longer than breakGap."""
    groups, cur = [], []
    def flush():
        if cur:
            groups.append({"words": list(cur), "start": cur[0]["start"], "lastEnd": cur[-1]["end"]})
            cur.clear()
    for i, w in enumerate(words):
        text = w["text"].strip()
        if not text:
            continue
        case = k.get("case", "sentence")
        if case == "upper" or k.get("caps"):
            text = text.upper()
        elif case == "lower":
            text = text.lower()
        w = {"text": text, "start": float(w["start"]), "end": float(w["end"])}
        if cur:
            chars = sum(len(x["text"]) for x in cur) + len(cur) + len(text)
            gap = w["start"] - cur[-1]["end"]
            if gap > k["breakGap"] or w["end"] - cur[0]["start"] > k.get("groupMaxSeconds", 99):
                flush()
            elif len(cur) >= k["maxWords"] or chars > k["maxChars"]:
                # never end a group on a weak word ("a", "de", "un"...): carry it to the next group
                carry = []
                while len(cur) > 1 and cur[-1]["text"].lower().strip(",") in WEAK:
                    carry.insert(0, cur.pop())
                flush()
                cur.extend(carry)
        cur.append(w)
        if text[-1] in ".?!,;:…":
            flush()
    flush()
    for i, g in enumerate(groups):
        nxt = groups[i + 1]["start"] if i + 1 < len(groups) else None
        end = g["lastEnd"] + k["holdMax"]
        if nxt is not None:
            end = min(end, nxt) if nxt - g["lastEnd"] > k["holdMax"] else nxt
        g["end"] = round(end, 4)
        del g["lastEnd"]
    return groups


def scoped(cmd, timeout):
    full = ["systemd-run", "--user", "--scope", "--quiet", "-p", f"MemoryMax={MEM}", "--"] + cmd
    print("+", " ".join(cmd), file=sys.stderr)
    env = dict(os.environ)
    run_dir = f"/run/user/{os.getuid()}"
    if "XDG_RUNTIME_DIR" not in env and os.path.isdir(run_dir):
        env["XDG_RUNTIME_DIR"] = run_dir
    r = subprocess.run(full, capture_output=True, text=True, timeout=timeout, env=env)
    if r.stdout.strip():
        print(r.stdout.strip()[-4000:], file=sys.stderr)
    if r.returncode != 0:
        print(r.stderr.strip()[-4000:], file=sys.stderr)
        raise SystemExit(f"command failed ({r.returncode}): {' '.join(cmd)}")
    return r


COMP = {"karaoke": "Karaoke", "title": "Title", "titlepanel": "TitlePanel", "callout": "Callout", "lowerthird": "LowerThird",
        "endcard": "EndCard", "transition": "Transition"}


def build(template, args):
    p = resolve(template, args.params, args.spec)
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)
    p["out"] = {"dir": out}
    if template == "karaoke":
        words = load(args.words or os.path.join(HERE, "examples", "words.json"))
        words = words.get("words", words) if isinstance(words, dict) else words
        p["groups"] = group_words(words, p["karaoke"])
        p["duration"] = round(p["groups"][-1]["end"] + p["karaoke"]["tailSeconds"], 3)
    with open(os.path.join(out, f"{template}.params.json"), "w", encoding="utf-8") as f:
        json.dump(p, f, ensure_ascii=False, indent=2)
    with open(os.path.join(HERE, "templates", "lib.js"), encoding="utf-8") as f:
        lib = f.read()
    with open(os.path.join(HERE, "templates", f"{template}.jsx"), encoding="utf-8") as f:
        body = f.read()
    jsx = os.path.join(out, f"{template}.gen.jsx")
    with open(jsx, "w", encoding="utf-8") as f:
        f.write("var P = " + json.dumps(p, ensure_ascii=False) + ";\n" + lib + "\n" + body)
    scoped([EC, "script", jsx], 300)
    proj = os.path.join(out, f"{template}.ecproj")
    comp = COMP[template]
    if args.template_export:
        export_template(template, proj, comp, out, p)
    if args.render:
        if template != "endcard":
            # alpha master for compositing (ProRes 4444 keeps straight alpha)
            scoped([EC, "--project", proj, "render", "--comp", comp, "--out", os.path.join(out, f"{template}.mov"),
                    "--format", "prores", "--prores", "4444", "--channels", "rgba", "--audio", "off"], 900)
        else:
            scoped([EC, "--project", proj, "render", "--comp", comp, "--out", os.path.join(out, f"{template}.mp4"),
                    "--format", "h264", "--audio", "off"], 900)
    if args.lottie:
        r = scoped([EC, "--json", "--project", proj, "exec", "file.exportLottie", "--params",
                    json.dumps({"comp": comp, "path": os.path.join(out, f"{template}.lottie.json")})], 300)
        with open(os.path.join(out, f"{template}.lottie.report.txt"), "w", encoding="utf-8") as f:
            f.write(r.stdout + "\n" + r.stderr)
    return proj


ESSENTIAL = {
    # template -> [(layer name, property path, control name)]; karaoke and title are data-driven
    # (one layer per word) and are regenerated from params instead.
    "titlepanel": [("line1", "text/sourceText", "Line 1"), ("line2", "text/sourceText", "Line 2")],
    "callout": [("label", "text/sourceText", "Label")],
    "lowerthird": [("name", "text/sourceText", "Name"), ("role", "text/sourceText", "Role")],
    "endcard": [("kicker", "text/sourceText", "Kicker"), ("keyword", "text/sourceText", "Keyword"),
                ("sub", "text/sourceText", "Subline"), ("handle", "text/sourceText", "Handle")],
}


def export_template(template, proj, comp, out, p):
    ctl = ESSENTIAL.get(template)
    if not ctl:
        return
    steps = [{"command": "essential.setPrimary", "params": {"comp": comp}},
             {"command": "essential.setName", "params": {"comp": comp, "name": f"CraftStudio {comp}"}}]
    for layer, path, name in ctl:
        prm = {"comp": comp, "layer": layer, "path": path, "name": name}
        steps.append({"command": "essential.addProperty", "params": prm})
    steps.append({"command": "essential.exportTemplate",
                  "params": {"comp": comp, "path": os.path.join(out, f"{template}.ectemplate"),
                             "name": f"CraftStudio {comp}"}})
    steps_path = os.path.join(out, f"{template}.essential.jsonl")
    with open(steps_path, "w", encoding="utf-8") as f:
        for s in steps:
            f.write(json.dumps(s, ensure_ascii=False) + "\n")
    scoped([EC, "--json", "--project", proj, "run", "--commands", steps_path, "--save"], 300)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("template", choices=TEMPLATES + ["all"])
    ap.add_argument("--out", required=True, help="output folder (outside the repo for renders)")
    ap.add_argument("--params", help="JSON overrides, same shape as defaults.json")
    ap.add_argument("--spec", help="style-spec.json (default kit/tokens/style-spec.json when present)")
    ap.add_argument("--words", help="karaoke: word timings JSON [{text,start,end}] in seconds")
    ap.add_argument("--render", action="store_true", help="render alpha .mov (overlays) or .mp4 (end card)")
    ap.add_argument("--lottie", action="store_true", help="export Lottie JSON and keep the export report")
    ap.add_argument("--template-export", action="store_true", help="also write an .ectemplate with exposed controls")
    args = ap.parse_args()
    if not shutil.which("systemd-run"):
        raise SystemExit("systemd-run not found")
    for t in (TEMPLATES if args.template == "all" else [args.template]):
        print(build(t, args))


if __name__ == "__main__":
    main()
