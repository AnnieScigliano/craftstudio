"""Edit intent -> frame-exact edited timeline.

Everything downstream (EffectCraft builds, FilmCraft plan, FFmpeg fallback) reads the Timeline, never
the raw intent, so every engine sees the same frames.

Layout rule (identical to the v3 pilot): each block lasts round(duration * fps) frames, blocks are
butted back to back; inside a block, source range k starts at round(sum of previous ranges * fps).

Anchors (anywhere a time is expected):
  number                         seconds from the block start (shots) / edited seconds (top level)
  {"block": id, "edge": "start|end"}
  {"word": "text", "near": s}    the source word whose text matches and whose start is nearest to s;
                                 resolves to that word's start on the edited timeline
  {"src": s}                     a source time inside some block's ranges
  {"shot": block_id, "index": i} start of shot i of that block
  + optional "offset": seconds
"""
import json
import re
import unicodedata

from . import intent as I


def norm(t):
    t = unicodedata.normalize("NFC", t.strip().lower())
    return re.sub(r"^[¿¡\"'«(]+|[\"'».,;:!?)…]+$", "", t)


def load_words(path):
    data = I.load_json(path)
    out = []
    if isinstance(data, dict) and "words" in data:
        data = data["words"]
    for seg in data:
        if "words" in seg:                       # faster-whisper segments
            for w in seg["words"]:
                out.append({"text": w["w"].strip(), "s": float(w["s"]), "e": float(w["e"]), "p": w.get("p")})
        else:                                    # flat [{text,start,end}]
            out.append({"text": seg["text"].strip(), "s": float(seg["start"]), "e": float(seg["end"])})
    out.sort(key=lambda w: w["s"])
    return out


class Timeline:
    def __init__(self, intent):
        self.intent = intent
        self.fps = intent["frame"]["fps"]
        self.W, self.H = intent["frame"]["width"], intent["frame"]["height"]
        self.words = {}
        for sid, s in intent.get("sources", {}).items():
            if s.get("words"):
                self.words[sid] = load_words(s["words"])
        self.blocks = []
        f = 0
        for b in intent["blocks"]:
            blk = dict(b)
            if "silence" in b:
                dur = b["silence"]
                blk["ranges"] = []
            else:
                dur = sum(z - a for a, z in b["ranges"])
            blk["frames"] = round(dur * self.fps)
            blk["start"] = f
            off, rs = 0.0, []
            for a, z in blk["ranges"]:
                rs.append({"src_in": a, "src_out": z, "f0": f + round(off * self.fps)})
                off += z - a
            for i, r in enumerate(rs):
                r["f1"] = rs[i + 1]["f0"] if i + 1 < len(rs) else f + blk["frames"]
            blk["rs"] = rs
            self.blocks.append(blk)
            f += blk["frames"]
        self.total = f
        self.by_id = {b["id"]: b for b in self.blocks}
        for b in self.blocks:
            b["shotf"] = self._shots(b)

    # ------------------------------------------------------------------ anchors
    def sec(self, frame):
        return frame / self.fps

    def src_to_frame(self, t, block=None):
        """Source seconds -> edited frame, through the block whose ranges contain t."""
        cands = [block] if block else self.blocks
        for b in cands:
            for r in b["rs"]:
                if r["src_in"] - 0.15 <= t <= r["src_out"] + 0.3:
                    tt = min(max(t, r["src_in"]), r["src_out"])
                    return r["f0"] + round((tt - r["src_in"]) * self.fps)
        raise ValueError(f"source time {t} is not inside any kept range" + (f" of {block['id']}" if block else ""))

    def find_word(self, text, near, source=None):
        ws = self.words[source or next(iter(self.words))]
        cand = [w for w in ws if norm(w["text"]) == norm(text)]
        if not cand:
            raise ValueError(f"word {text!r} not found")
        w = min(cand, key=lambda w: abs(w["s"] - near))
        if abs(w["s"] - near) > 1.0:
            raise ValueError(f"word {text!r} nearest to {near} is at {w['s']}")
        return w

    def anchor(self, a, block=None):
        """Resolve an anchor to an edited frame."""
        if isinstance(a, (int, float)):
            return (block["start"] if block else 0) + round(a * self.fps)
        off = round(a.get("offset", 0) * self.fps)
        if "block" in a:
            b = self.by_id[a["block"]]
            return (b["start"] + (b["frames"] if a.get("edge") == "end" else 0)) + off
        if "word" in a:
            w = self.find_word(a["word"], a["near"], a.get("source"))
            return self.src_to_frame(w["s"], block) + off
        if "src" in a:
            return self.src_to_frame(a["src"], block) + off
        if "shot" in a:
            return self.by_id[a["shot"]]["shotf"][a["index"]]["f0"] + off
        raise ValueError(f"bad anchor {a}")

    # ------------------------------------------------------------------ shots / clips
    def _shots(self, b):
        shots = []
        for s in b["shots"]:
            f0 = self.anchor(s.get("at", 0), b)
            shots.append(dict(s, f0=f0))
        for i, s in enumerate(shots):
            s["f1"] = shots[i + 1]["f0"] if i + 1 < len(shots) else b["start"] + b["frames"]
            if s["f1"] <= s["f0"]:
                raise ValueError(f"empty shot {i} in block {b['id']}")
        return shots

    def video_clips(self):
        """V1 clips in timeline order: {kind: source|still|endcard, f0, f1, ...}. Face shots are split at
        range boundaries (each piece is one source range)."""
        out = []
        for b in self.blocks:
            for si, s in enumerate(b["shotf"]):
                v = s["visual"]
                if v in self.intent.get("sources", {}):
                    for r in b["rs"]:
                        f0, f1 = max(s["f0"], r["f0"]), min(s["f1"], r["f1"])
                        if f1 <= f0:
                            continue
                        src_in = r["src_in"] + (f0 - r["f0"]) / self.fps
                        out.append({"kind": "source", "source": v, "block": b["id"], "shot": si, "f0": f0, "f1": f1,
                                    "src_in": src_in, "src_out": src_in + (f1 - f0) / self.fps,
                                    "center_x": s.get("center_x")})
                elif v == "endcard":
                    out.append({"kind": "endcard", "block": b["id"], "shot": si, "f0": s["f0"], "f1": s["f1"]})
                elif v in self.intent.get("stills", {}):
                    out.append({"kind": "still", "still": v, "block": b["id"], "shot": si, "f0": s["f0"], "f1": s["f1"]})
                else:
                    raise ValueError(f"unknown visual {v!r} in block {b['id']}")
        return out

    def audio_clips(self):
        """Voice: one clip per kept source range."""
        return [{"source": b["source"], "block": b["id"], "f0": r["f0"], "f1": r["f1"], "src_in": r["src_in"]}
                for b in self.blocks for r in b["rs"]]

    def framing(self, clips):
        """Punch-ins: toggle scale at every same-take jump cut (style-spec punch_in)."""
        pi = self.intent.get("punch_ins", {})
        scale, gap = pi.get("scale", 1.2), pi.get("min_source_gap_s", 0.12)
        prev, cur, jumps = None, 1.0, []
        for c in clips:
            if c["kind"] != "source":
                prev, cur = None, 1.0
                continue
            c["jump"] = False
            if prev is not None and prev["f1"] == c["f0"] and abs(c["src_in"] - prev["src_out"]) > gap \
                    and pi.get("mode", "jump_cuts") == "jump_cuts":
                cur = scale if cur == 1.0 else 1.0
                c["jump"] = True
                jumps.append({"at_s": round(self.sec(c["f0"]), 3), "src_gap_s": round(c["src_in"] - prev["src_out"], 3),
                              "scale": cur})
            c["punch"] = cur
            prev = c
        return jumps

    # ------------------------------------------------------------------ captions
    def caption_words(self, source, strip="", emphasis=()):
        """Words of the kept ranges on the edited timeline, grouped by block."""
        emph = {norm(e) for e in emphasis}
        per_block = []
        ws = self.words[source]
        for b in self.blocks:
            if b.get("source") != source:
                continue
            bw = []
            for r in b["rs"]:
                for w in ws:
                    if w["s"] >= r["src_in"] - 0.05 and w["e"] <= r["src_out"] + 0.12:
                        s = r["f0"] / self.fps + max(0.0, w["s"] - r["src_in"])
                        e = r["f0"] / self.fps + min(w["e"], r["src_out"]) - r["src_in"]
                        bw.append({"text": w["text"], "strip": strip, "start": round(s, 4), "end": round(max(e, s + 0.05), 4),
                                   "emph": norm(w["text"]) in emph, "src": w["s"]})
            per_block.append((b, bw))
        return per_block

    def summary(self):
        return [{"id": b["id"], "start_s": round(self.sec(b["start"]), 3), "dur_s": round(self.sec(b["frames"]), 3),
                 "ranges": b.get("ranges"),
                 "shots": [[s["visual"], round(self.sec(s["f0"]), 3)] for s in b["shotf"]]} for b in self.blocks]
