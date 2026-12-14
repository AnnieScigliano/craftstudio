"""Engine adapter: the only module that knows how to launch FilmCraft, EffectCraft and FFmpeg.

Versions and paths are pinned in pipeline/engines.json. Every call that can be heavy runs inside
`systemd-run --user --scope -p MemoryMax=<limit>` (shared VM, no swap). Callers pass argv lists
without the binary; the adapter adds the binary, the scope and the environment.
"""
import json
import os
import shlex
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PIPELINE = os.path.dirname(HERE)
REPO = os.path.dirname(PIPELINE)


def _expand(p):
    return os.path.expanduser(os.path.expandvars(p))


class Engines:
    def __init__(self, config=None, log=None, dry_run=False):
        with open(config or os.path.join(PIPELINE, "engines.json"), encoding="utf-8") as f:
            self.cfg = json.load(f)
        self.fc = _expand(os.environ.get("FILMCRAFT_CLI", self.cfg["filmcraft"]["cli"]))
        self.ec = _expand(os.environ.get("EFFECTCRAFT_CLI", self.cfg["effectcraft"]["cli"]))
        self.ffmpeg = self.cfg["ffmpeg"]["cli"]
        self.ffprobe = self.cfg["ffmpeg"]["ffprobe"]
        self.threads = str(self.cfg["ffmpeg"]["threads"])
        self.mem = os.environ.get("CRAFT_MEMORY_MAX", self.cfg["limits"]["memory_max"])
        self.timeouts = self.cfg["limits"]["timeout_s"]
        self.tps = self.cfg["filmcraft"]["ticks_per_second"]
        self.log = log            # list collecting every command line (goes into the manifest)
        self.dry_run = dry_run

    def versions(self):
        return {"filmcraft": self.cfg["filmcraft"]["version"], "effectcraft": self.cfg["effectcraft"]["version"]}

    def ticks(self, seconds):
        return int(round(seconds * self.tps))

    # ------------------------------------------------------------------ process
    def _run(self, argv, timeout, scoped=True, cwd=None, check=True):
        env = dict(os.environ)
        rd = f"/run/user/{os.getuid()}"
        if "XDG_RUNTIME_DIR" not in env and os.path.isdir(rd):
            env["XDG_RUNTIME_DIR"] = rd
        full = (["systemd-run", "--user", "--scope", "--quiet", "-p", f"MemoryMax={self.mem}", "--"] if scoped else []) + argv
        line = " ".join(shlex.quote(a) for a in argv)
        if self.log is not None:
            self.log.append(line)
        print("+", line[:400], file=sys.stderr)
        if self.dry_run:
            return subprocess.CompletedProcess(argv, 0, "", "")
        r = subprocess.run(full, capture_output=True, text=True, timeout=timeout, env=env, cwd=cwd)
        if check and r.returncode != 0:
            print(r.stdout[-3000:], r.stderr[-3000:], file=sys.stderr)
            raise SystemExit(f"engine command failed ({r.returncode}): {line[:300]}")
        return r

    # ------------------------------------------------------------------ EffectCraft
    def ec_script(self, jsx):
        return self._run([self.ec, "script", jsx], self.timeouts["script"])

    def ec_render_alpha(self, proj, comp, out):
        """ProRes 4444 with straight alpha (composites correctly in FilmCraft)."""
        return self._run([self.ec, "--project", proj, "render", "--comp", comp, "--out", out, "--format", "prores",
                          "--prores", "4444", "--channels", "rgba", "--audio", "off"], self.timeouts["render"])

    def ec_render_opaque(self, proj, comp, out):
        return self._run([self.ec, "--project", proj, "render", "--comp", comp, "--out", out, "--format", "h264",
                          "--audio", "off"], self.timeouts["render"])

    def ec_render_still(self, proj, comp, out, time=0.0):
        """One transparent PNG frame (static overlays become FilmCraft stills, not movies)."""
        return self._run([self.ec, "--project", proj, "render-frame", "--comp", comp, "--time", str(time),
                          "--out", out, "--transparent"], self.timeouts["script"])

    def ec_lottie(self, proj, comp, out):
        return self._run([self.ec, "--json", "--project", proj, "exec", "file.exportLottie", "--params",
                          json.dumps({"comp": comp, "path": out})], self.timeouts["script"])

    # ------------------------------------------------------------------ FilmCraft
    def fc_batch(self, steps, path, project=None, save_as=None, data_dir=None):
        """Write steps [(id, params)] as JSON Lines (replayable with `filmcraft-cli run`) and run them.
        Returns the per-line results."""
        with open(path, "w", encoding="utf-8") as f:
            for cid, prm in steps:
                f.write(json.dumps({"id": cid, "params": prm}, ensure_ascii=False) + "\n")
        argv = [self.fc, "--compact"]
        if data_dir:
            argv += ["--data-dir", data_dir]
        if project and not save_as:
            argv += ["--project", project, "--save"]
        argv += ["run", path]
        if save_as:
            argv += ["--save-as", save_as]
        r = self._run(argv, self.timeouts["export"])
        if self.dry_run:
            return [{"ok": True, "result": {}} for _ in steps]
        res = [json.loads(l) for l in r.stdout.splitlines() if l.strip().startswith("{")]
        bad = [x for x in res if not x.get("ok")]
        if bad or len(res) != len(steps):
            print(r.stdout[-3000:], r.stderr[-3000:], file=sys.stderr)
            raise SystemExit(f"FilmCraft batch failed: {path}: {bad[:1]}")
        return res

    def fc_render_frame(self, project, seconds, out, scale=None):
        argv = [self.fc, "--project", project, "render", "--seconds", f"{seconds:.3f}", "--out", out]
        if scale:
            argv += ["--scale", str(scale)]
        return self._run(argv, self.timeouts["script"])

    def fc_inspect(self, project):
        r = self._run([self.fc, "--project", project, "inspect", "sequence"], self.timeouts["script"], scoped=False)
        return json.loads(r.stdout) if r.stdout else {}

    # ------------------------------------------------------------------ FFmpeg
    def ffmpeg_run(self, args, timeout=None):
        """-threads N on every input (decoder threads; ProRes 4444 frame threading otherwise
        exceeds the 3 GB scope) and on the output, one filter thread."""
        a = []
        for x in args:
            if x == "-i":
                a += ["-threads", self.threads]
            a.append(x)
        return self._run([self.ffmpeg, "-v", "error", "-y", "-filter_complex_threads", "1"] + a[:-1] +
                         ["-threads", self.threads, a[-1]], timeout or self.timeouts["export"])

    def probe(self, path):
        r = subprocess.run([self.ffprobe, "-v", "error", "-show_entries",
                            "stream=codec_type,width,height,r_frame_rate,duration:format=duration",
                            "-of", "json", path], capture_output=True, text=True)
        return json.loads(r.stdout or "{}")

    def count_frames(self, path):
        if self.dry_run:
            return None
        r = subprocess.run([self.ffprobe, "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries",
                            "stream=nb_read_packets", "-of", "csv=p=0", path], capture_output=True, text=True)
        try:
            return int(r.stdout.strip())
        except ValueError:
            return None

    def loudness(self, path):
        """Integrated loudness, LRA and true peak via ebur128 (not scoped: light)."""
        r = subprocess.run([self.ffmpeg, "-nostats", "-threads", self.threads, "-i", path, "-map", "0:a",
                            "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
        out, res = r.stderr, {}
        tail = out[out.rfind("Summary:"):]
        for key, label in (("integrated_lufs", "I:"), ("lra_lu", "LRA:"), ("true_peak_dbtp", "Peak:")):
            i = tail.find(label)
            if i >= 0:
                try:
                    res[key] = float(tail[i + len(label):].split()[0])
                except ValueError:
                    pass
        return res
