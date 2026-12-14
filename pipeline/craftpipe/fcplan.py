"""FilmCraft plan: turn the Timeline + overlay renders into FilmCraft command batches and run them.

Batches (all saved as replayable JSON Lines in <work>/fc/):
  10-project.jsonl   new project, import media, new sequence           -> item ids
  20-place.jsonl     V1 footage/stills/end card, V2 fit foregrounds, V3+ overlays, A1 voice, A2 bed
                                                                          -> clip ids
  30-effects.jsonl   reframe + punch-ins, slow pushes, grade, voice gain/high-pass/edge fades,
                     bed gain + ducking keyframes, master limiter
  40-export.jsonl    export preset (-14 LUFS / -1 dBTP) + file.exportMedia

FilmCraft 0.21.1 conventions used here (see upstream/findings.md): motion `scale` is % of the
media's native pixels and `position` is in sequence pixels with the anchor at the media centre;
`effects.setParam` keyframe `time` is TIMELINE ticks; `setInterpolation` takes `mediaTime` in SOURCE
ticks (timeline - clip start + source in). 254,016,000,000 ticks per second.
"""
import json
import os

from .engines import REPO
from . import intent as I


def _media_size(eng, path):
    st = [s for s in eng.probe(path).get("streams", []) if s.get("codec_type") == "video"]
    return (st[0]["width"], st[0]["height"]) if st else (None, None)


def cover_motion(img_w, img_h, W, H, focus, zoom):
    """scale % and position that make the image cover the frame at `zoom` x cover, centred on focus
    (fractions of the image), clamped so the frame stays covered."""
    s = max(W / img_w, H / img_h) * zoom
    fx, fy = focus[0] * img_w, focus[1] * img_h
    hw, hh = W / 2 / s, H / 2 / s
    fx = min(max(fx, hw), img_w - hw)
    fy = min(max(fy, hh), img_h - hh)
    return s * 100, [W / 2 + (img_w / 2 - fx) * s, H / 2 + (img_h / 2 - fy) * s]


def assign_tracks(overlays, first):
    """Greedy: each overlay goes on the lowest track (>= first) free over its frames; `track` pins."""
    ends = {}
    for o in sorted(overlays, key=lambda o: (o.get("track") is None, o["f0"])):
        if o.get("track"):
            ends[o["track"]] = max(ends.get(o["track"], 0), o["f1"])
            continue
        n = first
        while ends.get(n, 0) > o["f0"]:
            n += 1
        o["track"] = n
        ends[n] = o["f1"]
    return max([first - 1] + list(ends)) if ends else first - 1


class FilmCraftPlan:
    def __init__(self, eng, intent, tl, work):
        self.eng, self.intent, self.tl = eng, intent, tl
        self.work = os.path.join(work, "fc")
        os.makedirs(self.work, exist_ok=True)
        self.proj = os.path.join(self.work, intent["id"] + "-" + intent.get("version", "v") + ".fcproj")
        self.data_dir = os.path.join(self.work, "filmcraft-data")
        os.makedirs(self.data_dir, exist_ok=True)
        self.T = eng.ticks
        self.fps = tl.fps
        self.report = {"batches": []}

    def t(self, frame):
        return self.T(frame / self.fps)

    def batch(self, name, steps, **kw):
        path = os.path.join(self.work, name)
        res = self.eng.fc_batch(steps, path, **kw)
        self.report["batches"].append(os.path.relpath(path, os.path.dirname(self.work)))
        return res

    # ------------------------------------------------------------------ build
    def run(self, clips, overlays, measured, do_export=True):
        it, tl, W, H = self.intent, self.tl, self.tl.W, self.tl.H
        # media list
        media = {}
        def add(path):
            media.setdefault(path, None)
            return path
        for sid, s in it["sources"].items():
            add(s["path"])
        for c in clips:
            if c["kind"] == "still":
                add(it["stills"][c["still"]]["path"])
            elif c["kind"] == "endcard":
                add(c["render"])
        for o in overlays:
            add(o["path"])
        bed = it.get("audio", {}).get("bed")
        if bed:
            add(bed["path"])
        paths = list(media)
        n_tracks = assign_tracks(overlays, 3)
        seq = I.load_json(os.path.join(REPO, "kit/filmcraft/presets/sequence-vertical-30.json"))["params"]
        seq = dict(seq, name=it["id"], width=W, height=H, fps=self.fps, video=max(3, n_tracks), audio=2)
        res = self.batch("10-project.jsonl", [("file.newProject", {"name": it["id"]}),
                                             ("file.import", {"paths": paths}),
                                             ("file.newSequence", seq)], save_as=self.proj)
        items = dict(zip(paths, res[1]["result"]["items"])) if res[1].get("result") else {p: i + 1 for i, p in enumerate(paths)}
        errs = res[1].get("result", {}).get("errors")
        if errs:
            raise SystemExit(f"FilmCraft import errors: {errs}")

        # ---- placements
        steps, refs = [], []
        def place(ref, prm):
            refs.append(ref)
            steps.append(("timeline.place", prm))
        for c in clips:
            dur = self.t(c["f1"]) - self.t(c["f0"])
            if c["kind"] == "source":
                place(("v", c), {"item": items[it["sources"][c["source"]]["path"]], "track": "V1", "time": self.t(c["f0"]),
                                 "insert": False, "sourceIn": self.T(c["src_in"]), "duration": dur, "audio": False})
            elif c["kind"] == "still":
                st = it["stills"][c["still"]]
                place(("v", c), {"item": items[st["path"]], "track": "V1", "time": self.t(c["f0"]), "insert": False,
                                 "duration": dur, "audio": False})
                if st.get("fit") == "fit_blur":
                    place(("fg", c), {"item": items[st["path"]], "track": "V2", "time": self.t(c["f0"]), "insert": False,
                                      "duration": dur, "audio": False})
            elif c["kind"] == "endcard":
                place(("v", c), {"item": items[c["render"]], "track": "V1", "time": self.t(c["f0"]), "insert": False,
                                 "duration": dur, "audio": False})
        for o in overlays:
            place(("o", o), {"item": items[o["path"]], "track": f"V{o['track']}", "time": self.t(o["f0"]), "insert": False,
                             "duration": self.t(o["f1"]) - self.t(o["f0"]), "audio": False})
        voice = tl.audio_clips()
        for a in voice:
            place(("a", a), {"item": items[it["sources"][a["source"]]["path"]], "track": "A1", "time": self.t(a["f0"]),
                             "insert": False, "sourceIn": self.T(a["src_in"]), "duration": self.t(a["f1"]) - self.t(a["f0"]),
                             "video": False})
        bed_ref = None
        if bed:
            bed_ref = {"bed": True}
            place(("b", bed_ref), {"item": items[bed["path"]], "track": "A2", "time": 0, "insert": False,
                                   "sourceIn": self.T(bed.get("source_in", 0.0)), "duration": self.t(tl.total), "video": False})
        res = self.batch("20-place.jsonl", steps, project=self.proj)
        for (kind, obj), r in zip(refs, res):
            cid = (r.get("result") or {}).get("clips", [0])[0]
            obj["fg_clip" if kind == "fg" else "clip"] = cid

        # ---- effects + audio
        steps = []
        sp = lambda clip, eff, param, value, **kw: steps.append(("effects.setParam", dict({"clip": clip, "effect": eff, "param": param, "value": value}, **kw)))
        src_cfg = {sid: s for sid, s in it["sources"].items()}
        grade = it.get("grade", {})
        for c in clips:
            if c["kind"] == "source":
                s = src_cfg[c["source"]]
                sw, sh = s["_size"]
                rf = s.get("reframe", {})
                cx = c.get("center_x") or rf.get("center", [sw / 2, sh / 2])[0]
                cy = rf.get("punch_center_y", sh / 2) if c.get("punch", 1.0) > 1.0 else sh / 2
                scale, pos = cover_motion(sw, sh, W, H, (cx / sw, cy / sh), c.get("punch", 1.0))
                c["motion"] = {"scale": round(scale, 3), "position": [round(pos[0], 2), round(pos[1], 2)]}
                sp(c["clip"], "motion", "scale", c["motion"]["scale"])
                sp(c["clip"], "motion", "position", c["motion"]["position"])
                g = grade.get(c["source"], {}).get("lumetri")
                if g:
                    steps.append(("effects.apply", {"clips": [c["clip"]], "effect": "lumetri"}))
                    for k, v in g.items():
                        sp(c["clip"], "lumetri", k, v)
            elif c["kind"] == "still":
                st = it["stills"][c["still"]]
                iw, ih = st["_size"]
                z0, z1 = st.get("push", [1.0, 1.0])
                t0, t1 = self.t(c["f0"]), self.t(c["f1"] - 1)
                if st.get("fit") == "fit_blur":
                    s0, p0 = cover_motion(iw, ih, W, H, (0.5, 0.5), 1.0)
                    sp(c["clip"], "motion", "scale", round(s0 * 1.05, 3))
                    steps.append(("effects.apply", {"clips": [c["clip"]], "effect": "gaussian_blur"}))
                    sp(c["clip"], "gaussian_blur", "blurriness", 80)
                    sp(c["clip"], "gaussian_blur", "repeat_edge", True)
                    steps.append(("effects.apply", {"clips": [c["clip"]], "effect": "brightness_contrast"}))
                    sp(c["clip"], "brightness_contrast", "brightness", -38)
                    fit = W / iw * 100
                    keys = [(t0, fit * z0), (t1, fit * z1)]
                    for tk, v in keys:
                        sp(c["fg_clip"], "motion", "scale", round(v, 3), time=tk, keyframe=True)
                    steps.append(("effects.setInterpolation", {"clip": c["fg_clip"], "effect": "motion", "param": "scale",
                                                               "mediaTime": 0, "interpolation": "easeIn"}))
                    continue
                (s0, p0), (s1, p1) = (cover_motion(iw, ih, W, H, st.get("focus", [0.5, 0.5]), z) for z in (z0, z1))
                if abs(z1 - z0) < 1e-6:
                    sp(c["clip"], "motion", "scale", round(s0, 3))
                    sp(c["clip"], "motion", "position", [round(p0[0], 2), round(p0[1], 2)])
                    continue
                for tk, s_, p_ in ((t0, s0, p0), (t1, s1, p1)):
                    sp(c["clip"], "motion", "scale", round(s_, 3), time=tk, keyframe=True)
                    sp(c["clip"], "motion", "position", [round(p_[0], 2), round(p_[1], 2)], time=tk, keyframe=True)
                # slow push: ease-in (style-spec punch_in.slow_push.ease); still media time starts at 0
                for prm in ("scale", "position"):
                    steps.append(("effects.setInterpolation", {"clip": c["clip"], "effect": "motion", "param": prm,
                                                               "mediaTime": 0, "interpolation": "easeIn"}))

        # voice: gain to the reference level, high-pass, 25/35 ms fades on discontinuous edges
        va = it.get("audio", {}).get("voice", {})
        vgain = measured.get("voice_gain_db", 0.0)
        steps.append(("clip.audioGain", {"clips": [a["clip"] for a in voice], "mode": "set", "db": round(vgain, 2)}))
        if va.get("highpass_hz"):
            steps.append(("effects.apply", {"clips": [a["clip"] for a in voice], "effect": "highpass"}))
            for a in voice:
                sp(a["clip"], 3, "cutoff", va["highpass_hz"])
        for i, a in enumerate(voice):
            prev = voice[i - 1] if i else None
            nxt = voice[i + 1] if i + 1 < len(voice) else None
            a_src_out = a["src_in"] + (a["f1"] - a["f0"]) / self.fps
            cut_in = not (prev and prev["f1"] == a["f0"] and abs(a["src_in"] - (prev["src_in"] + (prev["f1"] - prev["f0"]) / self.fps)) < 0.05)
            cut_out = not (nxt and nxt["f0"] == a["f1"] and abs(nxt["src_in"] - a_src_out) < 0.05)
            ks = []
            if cut_in:
                ks += [(a["f0"] / self.fps, -40.0), (a["f0"] / self.fps + 0.025, 0.0)]
            if cut_out:
                ks += [(a["f1"] / self.fps - 0.035, 0.0), (a["f1"] / self.fps - 0.002, -40.0)]
            for tt, v in ks:
                sp(a["clip"], 0, "level", v, time=self.T(tt), keyframe=True)

        # bed: gain to the reference, then the duck envelope (dB, linear between keys)
        if bed:
            steps.append(("clip.audioGain", {"clips": [bed_ref["clip"]], "mode": "set", "db": round(measured.get("bed_gain_db", 0.0), 2)}))
            env = self.bed_envelope(bed)
            for tt, v in env:
                sp(bed_ref["clip"], 0, "level", round(v, 2), time=self.T(tt), keyframe=True)
            self.report["bed_envelope"] = env
        master = it.get("audio", {}).get("master", {})
        if master.get("limiter_db") is not None:
            steps.append(("mixer.addInsert", {"strip": "Mix", "effect": "hard_limiter"}))
            steps.append(("mixer.setInsert", {"strip": "Mix", "slot": 0, "params": {"max": master["limiter_db"]}}))
        self.batch("30-effects.jsonl", steps, project=self.proj)
        if do_export:
            self.export(clips)
        return self.proj

    def bed_envelope(self, bed):
        tl = self.tl
        under, opn, ramp = bed["under_db"], bed["open_db"], bed.get("ramp_s", 0.7)
        total = tl.total / self.fps
        ivs = []
        for a in bed.get("open", []):
            b = tl.by_id[a["block"]]
            ivs.append((b["start"] / self.fps, (b["start"] + b["frames"]) / self.fps))
        ivs.sort()
        # merge touching intervals (oliva card + end card are adjacent)
        merged = []
        for s, e in ivs:
            if merged and s <= merged[-1][1] + 1e-6:
                merged[-1] = (merged[-1][0], max(e, merged[-1][1]))
            else:
                merged.append((s, e))
        pts = []
        for s, e in merged:
            if s <= 0:
                pts += [(0.0, opn)]
            else:
                pts += [(s - ramp, under), (s, opn)]
            if e >= total - 1e-6:
                pts += [(total - bed.get("fade_out_s", 0.8), opn), (total - 0.01, -60.0)]
            else:
                pts += [(e - ramp, opn), (e, under)]
        return [(round(t, 4), v) for t, v in pts]

    def segments(self, clips, max_s):
        """Split the timeline at V1 cuts into pieces no longer than max_s (memory: see export)."""
        cuts = sorted({c["f0"] for c in clips} | {self.tl.total})
        lim, segs, start = round(max_s * self.fps), [], 0
        prev = 0
        for f in cuts[1:]:
            if f - start > lim and prev > start:
                segs.append((start, prev))
                start = prev
            prev = f
        segs.append((start, self.tl.total))
        out = []
        for a, b in segs:                      # a single shot longer than max_s is split evenly
            n = max(1, -(-(b - a) // lim))
            step = -(-(b - a) // n)
            out += [(x, min(b, x + step)) for x in range(a, b, step)]
        return out

    def export(self, clips=None):
        """Segmented export. FilmCraft 0.21.1 holds ~2 GB for this project from the first frame and
        grows during an export (the single 68 s export was OOM-killed at the 3 GB scope limit), so
        the video is exported in cut-aligned segments, each in its own process (2 encoder threads),
        and the audio once for the whole timeline as WAV with the loudness target (-14 LUFS /
        -1 dBTP, measured on the WAV). FFmpeg then concatenates the video (stream copy) and muxes
        AAC audio. Same preset, same frames: the cut points are V1 cuts."""
        it = self.intent
        pre = I.load_json(os.path.join(REPO, it["export"].get("preset", "kit/filmcraft/presets/export-reel.json")))
        m = it.get("audio", {}).get("master", {})
        ex = it["export"]
        prm = json.loads(json.dumps(pre["params"]))
        st = prm.setdefault("settings", {})
        st["maxThreads"] = ex.get("max_threads", 2)
        lo = st.setdefault("effects", {}).setdefault("loudness", {})
        lo.update({"enabled": True, "target_lufs": float(m.get("lufs", -14)), "true_peak_dbtp": float(m.get("true_peak_dbtp", -1))})
        out = ex["path"]
        seg_dir = os.path.join(self.work, "segments")
        os.makedirs(seg_dir, exist_ok=True)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        self.batch("40-export-preset.jsonl", [(pre["command"], prm)], project=self.proj, data_dir=self.data_dir)
        wav = os.path.join(seg_dir, "mix.wav")
        self.batch("41-export-audio.jsonl", [("file.exportMedia", {"path": wav, "format": "wav", "wait": True,
                                                                   "settings": {"effects": {"loudness": lo}}})],
                   project=self.proj, data_dir=self.data_dir)
        segs = self.segments(clips or [], ex.get("segment_max_s", 8.0))
        paths = []
        for i, (a, b) in enumerate(segs):
            pth = os.path.join(seg_dir, f"v{i:02d}.mp4")
            paths.append(pth)
            self.batch(f"42-export-video-{i:02d}.jsonl", [("file.exportMedia", {
                "path": pth, "preset": prm["name"], "audio": False, "range": "custom",
                # FilmCraft takes floor(start*fps) .. ceil(end*fps) (exclusive): quarter-frame insets make
                # the frame range exact whatever the float rounding of a/fps, b/fps
                "startSeconds": (a + 0.25) / self.fps, "endSeconds": (b - 0.25) / self.fps, "wait": True})],
                project=self.proj, data_dir=self.data_dir)
            n = self.eng.count_frames(pth)
            if n is not None and n != b - a:
                raise SystemExit(f"segment {i} has {n} frames, expected {b - a}")
        lst = os.path.join(seg_dir, "video.txt")
        with open(lst, "w") as f:
            f.writelines(f"file '{p}'\n" for p in paths)
        self.eng.ffmpeg_run(["-f", "concat", "-safe", "0", "-i", lst, "-i", wav, "-map", "0:v", "-map", "1:a",
                             "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-shortest",
                             "-movflags", "+faststart", out])
        self.report["segments"] = [[round(a / self.fps, 3), round(b / self.fps, 3)] for a, b in segs]
        n = self.eng.count_frames(out)
        self.report["output_frames"] = n
        if n is not None and n != self.tl.total:
            raise SystemExit(f"output has {n} frames, expected {self.tl.total} (segments kept in {seg_dir})")
        for p in paths:
            os.remove(p)
        return out
