"""FFmpeg fallback (minimal): a draft render of the same Timeline without FilmCraft.

What it does: V1 only (face shots reframed with the same static 9:16 crop and the same jump-cut
punch-ins, stills cover-cropped at their start zoom), the karaoke overlay if its EffectCraft render
already exists in <work>/ec/captions, the voice ranges with 25/35 ms edge fades, and the bed at a
constant `under_db`, loudness-normalised to the intent's master target.

What is missing compared to the FilmCraft path (on purpose, it is a fallback):
  - slow pushes on stills, the fit_blur layout (spatial is cover-cropped), the grade
  - every other overlay (title, title box, tags, labels, Oliva cards, lower thirds, end card render:
    the end block is plain ink)
  - bed ducking/opening envelope and the master limiter
For the full look without the Craft engines, the v3 FFmpeg pilot (ContentCreators pilot/src/edit.py,
pilot/out/v3) remains the reference output.
"""
import os


def render(eng, intent, tl, work):
    W, H, fps = tl.W, tl.H, tl.fps
    out_dir = os.path.join(work, "fallback")
    os.makedirs(out_dir, exist_ok=True)
    clips = tl.video_clips()
    tl.framing(clips)
    pieces = []
    ink = intent.get("fallback", {}).get("background", "#16120D")
    for i, c in enumerate(clips):
        n = c["f1"] - c["f0"]
        p = os.path.join(out_dir, f"p{i:03d}.mp4")
        pieces.append(p)
        enc = ["-frames:v", str(n), "-an", "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-pix_fmt", "yuv420p", p]
        if c["kind"] == "source":
            s = intent["sources"][c["source"]]
            sw, sh = s["_size"]
            z = c.get("punch", 1.0)
            ch = sh / z
            cw = ch * W / H
            cx = c.get("center_x") or s.get("reframe", {}).get("center", [sw / 2])[0]
            cy = s.get("reframe", {}).get("punch_center_y", sh / 2) if z > 1 else sh / 2
            x = min(max(cx - cw / 2, 0), sw - cw)
            y = min(max(cy - ch / 2, 0), sh - ch)
            eng.ffmpeg_run(["-ss", f"{c['src_in']:.3f}", "-i", s["path"], "-vf",
                            f"crop={cw:.0f}:{ch:.0f}:{x:.0f}:{y:.0f},scale={W}:{H}:flags=lanczos,fps={fps},setsar=1"] + enc)
        elif c["kind"] == "still":
            st = intent["stills"][c["still"]]
            iw, ih = st["_size"]
            z = st.get("push", [1.0])[0]
            sc = max(W / iw, H / ih) * z
            fx, fy = st.get("focus", [0.5, 0.5])
            cw, ch = W / sc, H / sc
            x = min(max(fx * iw - cw / 2, 0), iw - cw)
            y = min(max(fy * ih - ch / 2, 0), ih - ch)
            eng.ffmpeg_run(["-loop", "1", "-i", st["path"], "-vf",
                            f"crop={cw:.0f}:{ch:.0f}:{x:.0f}:{y:.0f},scale={W}:{H}:flags=lanczos,fps={fps},setsar=1,format=yuv420p"] + enc)
        else:
            eng.ffmpeg_run(["-f", "lavfi", "-i", f"color=c={ink}:s={W}x{H}:r={fps}"] + enc)
    lst = os.path.join(out_dir, "pieces.txt")
    with open(lst, "w") as f:
        f.writelines(f"file '{p}'\n" for p in pieces)
    video = os.path.join(out_dir, "video.mp4")
    eng.ffmpeg_run(["-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", video])

    # audio: voice ranges placed on the edited timeline + constant bed
    src = intent["sources"][intent["audio"]["voice"]["source"]]["path"]
    parts, labels = [], []
    for i, a in enumerate(tl.audio_clips()):
        d = (a["f1"] - a["f0"]) / fps
        ms = int(round(a["f0"] / fps * 1000))
        parts.append(f"[0:a]atrim={a['src_in']}:{a['src_in'] + d},asetpts=PTS-STARTPTS,afade=t=in:d=0.025,"
                     f"afade=t=out:st={d - 0.035:.3f}:d=0.035,adelay={ms}|{ms}[v{i}]")
        labels.append(f"[v{i}]")
    total = tl.total / fps
    graph = ";".join(parts) + ";" + "".join(labels) + f"amix=inputs={len(labels)}:normalize=0,apad,atrim=0:{total:.3f}[voice]"
    inputs = ["-i", src]
    bed = intent["audio"].get("bed")
    if bed:
        inputs += ["-i", bed["path"]]
        graph += f";[1:a]atrim=0:{total:.3f},volume={bed['under_db'] - 3}dB[bed];[voice][bed]amix=inputs=2:normalize=0[mix]"
    else:
        graph += ";[voice]anull[mix]"
    m = intent["audio"].get("master", {})
    graph += f";[mix]loudnorm=I={m.get('lufs', -14)}:TP={m.get('true_peak_dbtp', -1)}:LRA=11[a]"
    audio = os.path.join(out_dir, "audio.wav")
    eng.ffmpeg_run(inputs + ["-filter_complex", graph, "-map", "[a]", "-ar", "48000", audio])

    out = os.path.join(out_dir, os.path.basename(intent["export"]["path"]).replace(".mp4", "-ffmpeg-fallback.mp4"))
    kar = os.path.join(work, "ec", "captions", "captions.mov")
    if os.path.exists(kar):
        eng.ffmpeg_run(["-i", video, "-i", kar, "-i", audio, "-filter_complex", "[0:v][1:v]overlay=0:0:eof_action=pass[v]",
                        "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p",
                        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", out])
    else:
        eng.ffmpeg_run(["-i", video, "-i", audio, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                        "-movflags", "+faststart", "-shortest", out])
    for p in pieces:
        os.remove(p)
    return out
