// Light background music, synthesised from code (no samples, no licences), then laid under the demo video.
// Soft pad + gentle plucked arpeggio + light beat, 96 BPM, A minor: Am – F – C – G.
// Output: out/music.wav and out/rotera-pot-demo-music.mp4
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import ffmpeg from "ffmpeg-static";

const OUT = path.resolve(__dirname, "out");
const VIDEO = path.join(OUT, "rotera-pot-demo.mp4");
const FF = ffmpeg as unknown as string;

function videoSeconds(): number {
  try {
    execFileSync(FF, ["-i", VIDEO], { stdio: "pipe" });
  } catch (e) {
    const m = String((e as { stderr?: Buffer }).stderr).match(/Duration: (\d+):(\d+):([\d.]+)/);
    if (m) return +m[1] * 3600 + +m[2] * 60 + +m[3];
  }
  throw new Error("could not read video duration");
}

const SR = 44100;
const LEN = videoSeconds();
const N = Math.ceil((LEN + 1) * SR);
const L = new Float32Array(N);
const R = new Float32Array(N);

const BPM = 96;
const BEAT = 60 / BPM;
const BAR = 4 * BEAT;
const CHORD_BARS = 2;
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// Am, F, C, G (close voicings) and their bass roots
const CHORDS = [
  { notes: [57, 60, 64], bass: 45 },
  { notes: [57, 60, 65], bass: 41 },
  { notes: [55, 60, 64], bass: 48 },
  { notes: [55, 59, 62], bass: 43 },
];

const add = (i: number, v: number, pan = 0) => {
  if (i < 0 || i >= N) return;
  L[i] += v * (1 - pan) * 0.5 * 2 ** 0.5;
  R[i] += v * (1 + pan) * 0.5 * 2 ** 0.5;
};

const INTRO = 2 * BAR; // pad + arp only
const OUTRO_START = LEN - 7; // beat stops, final chord rings
const beatOn = (t: number) => t >= INTRO && t < OUTRO_START;

// Pad: each chord held for CHORD_BARS bars with soft attack/release; slightly detuned left/right
const chordLen = CHORD_BARS * BAR;
for (let k = 0; k * chordLen < LEN; k++) {
  const start = k * chordLen;
  const isLast = (k + 1) * chordLen >= OUTRO_START;
  const chord = isLast ? CHORDS[0] : CHORDS[k % CHORDS.length];
  const dur = isLast ? LEN - start : chordLen + 0.6;
  const s0 = Math.floor(start * SR);
  const n = Math.floor(dur * SR);
  for (const note of chord.notes) {
    const f = hz(note);
    for (let j = 0; j < n; j++) {
      const t = j / SR;
      const env = Math.min(1, t / 0.9) * Math.min(1, (dur - t) / (isLast ? 3.5 : 0.8));
      const ph = 2 * Math.PI * t;
      const vL = Math.sin(ph * f * 0.997) + 0.25 * Math.sin(ph * f * 2 * 0.997) + 0.1 * Math.sin(ph * f * 3);
      const vR = Math.sin(ph * f * 1.003) + 0.25 * Math.sin(ph * f * 2 * 1.003) + 0.1 * Math.sin(ph * f * 3);
      const i = s0 + j;
      if (i < N) {
        L[i] += 0.045 * env * vL;
        R[i] += 0.045 * env * vR;
      }
    }
  }
  if (isLast) break;
}

// Pluck arpeggio: eighth notes over the chord, one octave up, panned gently left/right
function pluck(t0: number, f: number, gain: number, pan: number) {
  const s0 = Math.floor(t0 * SR);
  const n = Math.floor(1.2 * SR);
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 5.5);
    const ph = 2 * Math.PI * f * t;
    add(s0 + j, gain * env * (Math.sin(ph) + 0.35 * Math.sin(2 * ph) * Math.exp(-t * 9)), pan);
  }
}
const PATTERN = [0, 1, 2, 1, 0, 2, 1, 2];
for (let t = 0, step = 0; t < OUTRO_START; t += BEAT / 2, step++) {
  const k = Math.floor(t / chordLen);
  const chord = CHORDS[k % CHORDS.length];
  const note = chord.notes[PATTERN[step % PATTERN.length]] + 12;
  const fadeIn = Math.min(1, t / INTRO);
  pluck(t, hz(note), 0.07 * (0.4 + 0.6 * fadeIn), step % 2 ? 0.35 : -0.35);
}
// final pluck on the tonic
pluck(OUTRO_START, hz(69), 0.08, 0);

// Bass: soft sine on the root, one note per beat with a short decay
for (let t = INTRO; t < OUTRO_START; t += BEAT) {
  const k = Math.floor(t / chordLen);
  const f = hz(CHORDS[k % CHORDS.length].bass);
  const s0 = Math.floor(t * SR);
  const n = Math.floor(BEAT * SR);
  for (let j = 0; j < n; j++) {
    const tt = j / SR;
    const env = Math.min(1, tt / 0.01) * Math.exp(-tt * 3) * Math.min(1, (BEAT - tt) / 0.03);
    add(s0 + j, 0.13 * env * Math.sin(2 * Math.PI * f * tt));
  }
}

// Light beat: soft kick on 1 and 3, quiet hats on the off-beats
let seed = 1;
const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
for (let t = INTRO; t < OUTRO_START; t += BEAT) {
  const beatNo = Math.round(t / BEAT) % 4;
  if (beatOn(t) && (beatNo === 0 || beatNo === 2)) {
    const s0 = Math.floor(t * SR);
    let ph = 0;
    for (let j = 0; j < 0.3 * SR; j++) {
      const tt = j / SR;
      const f = 48 + 70 * Math.exp(-tt * 28);
      ph += (2 * Math.PI * f) / SR;
      add(s0 + j, 0.22 * Math.exp(-tt * 11) * Math.sin(ph));
    }
  }
  const th = t + BEAT / 2;
  if (beatOn(th)) {
    const s0 = Math.floor(th * SR);
    let prev = 0;
    for (let j = 0; j < 0.05 * SR; j++) {
      const x = noise();
      const hp = x - prev; // crude high-pass
      prev = x;
      add(s0 + j, 0.018 * Math.exp((-j / SR) * 70) * hp, 0.2);
    }
  }
}

// Simple stereo echo for space
const d1 = Math.floor(BEAT * 0.75 * SR);
for (let i = d1; i < N; i++) {
  L[i] += 0.22 * R[i - d1];
  R[i] += 0.22 * L[i - d1];
}

// Normalise to -3 dBFS and write a 16-bit WAV
let peak = 0;
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const g = 0.707 / peak;
const buf = Buffer.alloc(44 + N * 4);
buf.write("RIFF", 0);
buf.writeUInt32LE(36 + N * 4, 4);
buf.write("WAVEfmt ", 8);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write("data", 36);
buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g)) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g)) * 32767), 46 + i * 4);
}
const wav = path.join(OUT, "music.wav");
fs.writeFileSync(wav, buf);

// Lay it under the video: gentle fades, quiet background level
const dest = path.join(OUT, "rotera-pot-demo-music.mp4");
execFileSync(
  FF,
  [
    "-y", "-i", VIDEO, "-i", wav,
    "-filter_complex",
    `[1:a]atrim=0:${LEN.toFixed(2)},afade=t=in:st=0:d=1.5,afade=t=out:st=${(LEN - 3).toFixed(2)}:d=3,loudnorm=I=-20:TP=-2:LRA=11[a]`,
    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-shortest", "-movflags", "+faststart", dest,
  ],
  { stdio: "inherit" },
);
console.log(`music ${LEN.toFixed(1)} s -> ${dest}`);
