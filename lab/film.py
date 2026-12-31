# Joins the frames and the sound into a film.   python lab/film.py <folder from film.mjs> <film.mp4>
import glob, json, os, subprocess, sys
here, out = sys.argv[1], sys.argv[2]
ff = os.environ.get("FFMPEG") or next(iter(glob.glob(os.path.join(os.path.dirname(__file__), "..", "..", "Heat", "deps", "imageio_ffmpeg", "binaries", "ffmpeg*"))), "ffmpeg")
d = json.load(open(os.path.join(here, "frames.json"))); f = d["frames"]; end = f[-1]["t"] + 0.5
with open(os.path.join(here, "list.txt"), "w") as l:
    l.write("ffconcat version 1.0\n")
    for a, b in zip(f, f[1:] + [{"t": end}]): l.write(f"file 'frames/{a['n']}.jpg'\nduration {max(0.001, b['t'] - a['t']):.5f}\n")
    l.write(f"file 'frames/{f[-1]['n']}.jpg'\n")
length = end - f[0]["t"]; late = f[0]["t"] - d["t0"]
subprocess.run([ff, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", os.path.join(here, "list.txt"), "-ss", f"{max(0, late):.3f}", "-i", os.path.join(here, "sound.webm"),
  "-filter_complex", f"[0:v]fps=30,format=yuv420p[v];[1:a]loudnorm=I=-15:TP=-1.5:LRA=9,afade=t=out:st={length-1.2:.2f}:d=1.2[a]", "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-t", f"{length:.2f}", out], check=True)
print(f"{length:.1f}s, {os.path.getsize(out)/1e6:.1f} MB, {len(f)/length:.0f} frames a second were filmed")
