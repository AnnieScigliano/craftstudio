"""QA: caption timing against the rendered audio, and dead-air check (pure Python + FFmpeg).

  python3 -m craftpipe.qa captions --video OUT.mp4 --groups <work>/caption-groups.json

Voice activity = 10 ms RMS above (speech median - 15 dB); the bed sits 19 dB under the voice so it
stays below the threshold. Reports, for every caption group, the offset from the group's first
word to the nearest voice onset (rising edge), the share of words whose onset frame has voice
within +-100 ms, captions on screen over >0.5 s of silence, and the longest pause inside speech.
"""
import argparse
import array
import json
import math
import os
import statistics
import subprocess
import sys

RATE, HOP = 8000, 80          # 10 ms


def envelope(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-threads", "2", "-i", path, "-map", "0:a", "-ac", "1", "-ar", str(RATE),
                          "-f", "s16le", "-"], capture_output=True).stdout
    a = array.array("h"); a.frombytes(raw)
    env = []
    for i in range(0, len(a) - HOP, HOP):
        s = sum(x * x for x in a[i:i + HOP]) / HOP
        env.append(10 * math.log10(s / 32768 ** 2 + 1e-12))
    return env


def captions(video, groups_path, speech_spans=None):
    env = envelope(video)
    loud = sorted(e for e in env if e > -60)
    med = loud[len(loud) * 3 // 4] if loud else -30
    thr = med - 15
    vad = [e > thr for e in env]
    # smooth: fill 60 ms holes, drop 40 ms blips
    def fill(v, n, val):
        out, i = list(v), 0
        while i < len(v):
            if v[i] != val:
                j = i
                while j < len(v) and v[j] != val:
                    j += 1
                if j - i <= n and i > 0 and j < len(v):
                    for k in range(i, j):
                        out[k] = val
                i = j
            else:
                i += 1
        return out
    vad = fill(fill(vad, 6, True), 4, False)
    onsets = [i / 100 for i in range(1, len(vad)) if vad[i] and not vad[i - 1]]
    groups = json.load(open(groups_path, encoding="utf-8"))
    offs, word_hits, words, silent_caps = [], 0, 0, []
    for g in groups:
        t = g["words"][0]["start"]
        near = min(onsets, key=lambda o: abs(o - t)) if onsets else t
        if abs(near - t) <= 0.3:
            offs.append(near - t)
        for w in g["words"]:
            words += 1
            i0, i1 = max(0, int((w["start"] - 0.1) * 100)), int((w["start"] + 0.1) * 100)
            if any(vad[i0:i1 + 1]):
                word_hits += 1
        i0, i1 = int(g["start"] * 100), int(g["end"] * 100)
        run = best = 0
        for k in range(i0, min(i1, len(vad))):
            run = run + 1 if not vad[k] else 0
            best = max(best, run)
        if best > 50:
            silent_caps.append({"group": " ".join(w["text"] for w in g["words"]), "start": g["start"], "silence_s": best / 100})
    # longest pause while captions are running (speech region)
    pauses = []
    if groups:
        a, b = int(groups[0]["start"] * 100), int(groups[-1]["end"] * 100)
        run = 0
        for k in range(a, min(b, len(vad))):
            if not vad[k]:
                run += 1
            else:
                if run:
                    pauses.append((run / 100, k / 100 - run / 100))
                run = 0
    pauses.sort(reverse=True)
    return {
        "vad_threshold_db": round(thr, 1),
        "groups": len(groups),
        "group_onset_offset_s": {"median": round(statistics.median(offs), 3) if offs else None,
                                 "median_abs": round(statistics.median(abs(x) for x in offs), 3) if offs else None,
                                 "within_100ms": round(sum(abs(x) <= 0.1 for x in offs) / max(1, len(offs)), 3),
                                 "matched": len(offs)},
        "words_with_voice_within_100ms": round(word_hits / max(1, words), 3),
        "captions_over_silence_gt_0.5s": silent_caps,
        "longest_pauses_s": [{"dur": round(d, 2), "at": round(t, 2)} for d, t in pauses[:5]],
    }


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("captions")
    c.add_argument("--video", required=True); c.add_argument("--groups", required=True)
    a = ap.parse_args()
    print(json.dumps(captions(a.video, a.groups), ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
