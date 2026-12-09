// Cuts raw.webm into the final demo: action parts at normal speed, waiting parts fast-forwarded,
// total kept under the 3-minute limit. Output: out/rotera-pot-demo.mp4
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import ffmpeg from "ffmpeg-static";

const OUT = path.resolve(__dirname, "out");
const MAX = Number(process.env.MAX_SECONDS || 170);
const { total, segs } = JSON.parse(fs.readFileSync(path.join(OUT, "segments.json"), "utf8")) as {
  total: number;
  segs: { from: number; to: number; speed: number; label: string }[];
};

// Timeline: normal parts between fast-forward parts.
type Part = { from: number; to: number; speed: number };
const parts: Part[] = [];
let cursor = 0;
for (const s of [...segs].sort((a, b) => a.from - b.from)) {
  if (s.from > cursor) parts.push({ from: cursor, to: s.from, speed: 1 });
  parts.push({ from: s.from, to: s.to, speed: s.speed });
  cursor = s.to;
}
if (cursor < total) parts.push({ from: cursor, to: total, speed: 1 });

const length = (ps: Part[], ffBoost = 1, global = 1) =>
  ps.reduce((sum, p) => sum + (p.to - p.from) / (p.speed === 1 ? 1 : p.speed * ffBoost), 0) / global;

// Speed up the waiting parts first; only if that is not enough, speed up everything a little.
let boost = 1;
while (length(parts, boost) > MAX && boost < 8) boost += 0.25;
let global = 1;
while (length(parts, boost, global) > MAX && global < 2) global += 0.05;

const filters: string[] = [];
parts.forEach((p, i) => {
  const sp = (p.speed === 1 ? 1 : p.speed * boost) * global;
  filters.push(`[0:v]trim=start=${p.from.toFixed(2)}:end=${p.to.toFixed(2)},setpts=(PTS-STARTPTS)/${sp.toFixed(3)}[v${i}]`);
});
filters.push(`${parts.map((_, i) => `[v${i}]`).join("")}concat=n=${parts.length}:v=1:a=0[out]`);

const dest = path.join(OUT, "rotera-pot-demo.mp4");
execFileSync(
  ffmpeg as unknown as string,
  ["-y", "-i", path.join(OUT, "raw.webm"), "-filter_complex", filters.join(";"), "-map", "[out]", "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", dest],
  { stdio: "inherit" },
);
console.log(`raw ${total.toFixed(0)} s -> final about ${length(parts, boost, global).toFixed(0)} s (wait x${boost}, global x${global.toFixed(2)}): ${dest}`);
