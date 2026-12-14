"""Review artefacts: a labelled 2-up side-by-side video and a labelled still contact sheet.

  python3 -m craftpipe.compare sbs --a OURS.mp4 --b REF.mp4 --out SBS.mp4 --la "..." --lb "..." [--b-start S] [--height 1280]
  python3 -m craftpipe.compare sheet --out SHEET.jpg --col "v3 (FFmpeg):v3.mp4:1,5,12" --col "v4:v4.mp4:1,5,12" ...
          [--row-labels "hook,face,..."] [--cell-height 640]

Both run FFmpeg only (-threads 2) under the engine adapter's memory scope.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from craftpipe.engines import Engines  # noqa: E402

FONT = os.path.expanduser("~/.local/share/fonts/craftstudio/Inter-VF.ttf")


def _esc(t):
    return t.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace("%", "\\%")


def label(text, size, bar):
    return (f"pad=iw:ih+{bar}:0:{bar}:color=#16120D,"
            f"drawtext=fontfile={FONT}:text='{_esc(text)}':fontcolor=#F4EEE2:fontsize={size}:x=(w-text_w)/2:y=({bar}-text_h)/2")


def side_by_side(eng, a, b, out, la, lb, b_start=0.0, height=1280, duration=None, audio="a"):
    dur = duration or float(eng.probe(a)["format"]["duration"])
    bar = max(48, height // 20)
    fs = bar * 0.36
    graph = (f"[0:v]fps=30,scale=-2:{height}:flags=lanczos,setsar=1,{label(la, fs, bar)}[l];"
             f"[1:v]fps=30,scale=-2:{height}:flags=lanczos,setsar=1,{label(lb, fs, bar)}[r];"
             f"[l][r]hstack=inputs=2,pad=iw+0:ih:0:0[v]")
    amap = "0:a" if audio == "a" else "1:a"
    eng.ffmpeg_run(["-t", f"{dur:.3f}", "-i", a, "-ss", f"{b_start:.3f}", "-t", f"{dur:.3f}", "-i", b,
                    "-filter_complex", graph, "-map", "[v]", "-map", amap, "-c:v", "libx264", "-crf", "22",
                    "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest",
                    "-movflags", "+faststart", out])
    return out


def contact_sheet(eng, out, cols, row_labels=None, cell_h=640):
    """cols: [(label, path, [times])]; every column has the same number of times (one row each)."""
    n = len(cols[0][2])
    inputs, chains, k = [], [], 0
    cw = int(cell_h * 9 / 16) // 2 * 2
    bar = max(36, cell_h // 16)
    for ci, (lab, path, times) in enumerate(cols):
        for ri, t in enumerate(times):
            inputs += ["-ss", f"{t:.3f}", "-i", path]
            txt = f"{lab} · {t:.1f}s" + (f" · {row_labels[ri]}" if row_labels else "")
            chains.append(f"[{k}:v]trim=end_frame=1,scale={cw}:{cell_h}:force_original_aspect_ratio=decrease,"
                          f"pad={cw}:{cell_h}:(ow-iw)/2:(oh-ih)/2:color=#16120D,setsar=1,{label(txt, bar * 0.45, bar)}[c{ci}_{ri}]")
            k += 1
    rows = []
    for ri in range(n):
        rows.append("".join(f"[c{ci}_{ri}]" for ci in range(len(cols))) + f"hstack=inputs={len(cols)}[r{ri}]")
    graph = ";".join(chains + rows) + ";" + "".join(f"[r{ri}]" for ri in range(n)) + f"vstack=inputs={n}[v]"
    eng.ffmpeg_run(inputs + ["-filter_complex", graph, "-map", "[v]", "-frames:v", "1", "-q:v", "3", out])
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("sbs")
    s.add_argument("--a", required=True); s.add_argument("--b", required=True); s.add_argument("--out", required=True)
    s.add_argument("--la", required=True); s.add_argument("--lb", required=True)
    s.add_argument("--b-start", type=float, default=0.0); s.add_argument("--height", type=int, default=1280)
    s.add_argument("--duration", type=float)
    c = sub.add_parser("sheet")
    c.add_argument("--out", required=True)
    c.add_argument("--col", action="append", required=True, help="label:path:t1,t2,...")
    c.add_argument("--row-labels")
    c.add_argument("--cell-height", type=int, default=640)
    a = ap.parse_args()
    eng = Engines()
    if a.cmd == "sbs":
        print(side_by_side(eng, a.a, a.b, a.out, a.la, a.lb, a.b_start, a.height, a.duration))
    else:
        cols = []
        for spec in a.col:
            lab, path, ts = spec.rsplit(":", 2)
            cols.append((lab, path, [float(x) for x in ts.split(",")]))
        print(contact_sheet(eng, a.out, cols, a.row_labels.split(",") if a.row_labels else None, a.cell_height))


if __name__ == "__main__":
    main()
