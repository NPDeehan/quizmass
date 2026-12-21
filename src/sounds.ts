/**
 * Buzz sounds. Ten of them, each with its own character, so a room can hear
 * who got in first. They are synthesised with the Web Audio API rather than
 * loaded as files: nothing to host, nothing to download, and they start
 * instantly when someone buzzes.
 *
 * Browsers refuse to make sound until the user has interacted with the page,
 * so call unlockAudio() from a tap (joining, or the big screen's sound button).
 */

export interface BuzzSound {
  name: string;
  play: (ctx: AudioContext, out: GainNode, t: number) => void;
}

/** One oscillator with an attack/decay envelope. */
function tone(
  ctx: AudioContext,
  out: GainNode,
  opts: {
    type: OscillatorType;
    from: number;
    to?: number;
    start: number;
    length: number;
    gain?: number;
    /** Hz of a wobble applied to the pitch. */
    wobble?: number;
    wobbleDepth?: number;
  },
) {
  const { type, from, to = from, start, length, gain = 0.25, wobble, wobbleDepth = 30 } = opts;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + length);

  if (wobble) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = wobble;
    depth.gain.value = wobbleDepth;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(start);
    lfo.stop(start + length);
  }

  env.gain.setValueAtTime(0, start);
  env.gain.linearRampToValueAtTime(gain, start + 0.012);
  env.gain.setValueAtTime(gain, start + length * 0.6);
  env.gain.exponentialRampToValueAtTime(0.0001, start + length);

  osc.connect(env).connect(out);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

export const BUZZ_SOUNDS: BuzzSound[] = [
  {
    name: "Klaxon",
    play: (c, o, t) => tone(c, o, { type: "square", from: 233, to: 185, start: t, length: 0.42, gain: 0.22 }),
  },
  {
    name: "Double beep",
    play: (c, o, t) => {
      tone(c, o, { type: "square", from: 880, start: t, length: 0.11 });
      tone(c, o, { type: "square", from: 880, start: t + 0.15, length: 0.11 });
    },
  },
  {
    name: "Boing",
    play: (c, o, t) =>
      tone(c, o, { type: "sine", from: 700, to: 150, start: t, length: 0.4, gain: 0.26, wobble: 14, wobbleDepth: 60 }),
  },
  {
    name: "Trill",
    play: (c, o, t) => {
      for (let i = 0; i < 4; i++) {
        tone(c, o, { type: "triangle", from: i % 2 ? 988 : 740, start: t + i * 0.085, length: 0.08, gain: 0.26 });
      }
    },
  },
  {
    name: "Foghorn",
    play: (c, o, t) => tone(c, o, { type: "sawtooth", from: 128, to: 110, start: t, length: 0.55, gain: 0.26 }),
  },
  {
    name: "Zap",
    play: (c, o, t) => tone(c, o, { type: "sawtooth", from: 1600, to: 240, start: t, length: 0.3, gain: 0.26 }),
  },
  {
    name: "Chime",
    play: (c, o, t) => {
      tone(c, o, { type: "sine", from: 1046, start: t, length: 0.5, gain: 0.17 });
      tone(c, o, { type: "sine", from: 1568, start: t + 0.04, length: 0.46, gain: 0.1 });
    },
  },
  {
    name: "Bubble",
    play: (c, o, t) => tone(c, o, { type: "sine", from: 260, to: 1000, start: t, length: 0.26, gain: 0.28 }),
  },
  {
    name: "Rasp",
    play: (c, o, t) =>
      tone(c, o, { type: "square", from: 150, start: t, length: 0.38, gain: 0.24, wobble: 28, wobbleDepth: 55 }),
  },
  {
    name: "Ping pong",
    play: (c, o, t) => {
      tone(c, o, { type: "triangle", from: 1318, start: t, length: 0.13, gain: 0.28 });
      tone(c, o, { type: "triangle", from: 880, start: t + 0.14, length: 0.2, gain: 0.28 });
    },
  },
];

export const BUZZ_COUNT = BUZZ_SOUNDS.length;

/**
 * Fallback only: a sound picked from the player's id. Spread evenly, but
 * random, so two players in a room often land on the same one. Prefer
 * buzzSoundIndex in game.ts, which hands out a different sound to each of
 * the first ten to join.
 */
export function hashedBuzzIndex(uid: string): number {
  let h = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % BUZZ_COUNT;
}

export const buzzName = (index: number) => BUZZ_SOUNDS[index % BUZZ_COUNT].name;

// ---------- Playback ----------

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

function audio(): { ctx: AudioContext; master: GainNode } | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  }
  return master ? { ctx, master } : null;
}

/**
 * Call from a real tap or click. Browsers (iOS especially) keep audio silent
 * until then, and a context created outside a gesture stays suspended.
 */
export function unlockAudio(): void {
  const a = audio();
  if (a && a.ctx.state !== "running") void a.ctx.resume();
}

/**
 * Unlocks on the first tap anywhere, so sound still works for someone who
 * reloads their phone mid-quiz and never taps "Join" again.
 */
export function installAudioUnlock(): void {
  if (typeof document === "undefined") return;
  const once = () => {
    unlockAudio();
    document.removeEventListener("pointerdown", once);
    document.removeEventListener("keydown", once);
  };
  document.addEventListener("pointerdown", once);
  document.addEventListener("keydown", once);
}

export function audioReady(): boolean {
  return !!ctx && ctx.state === "running";
}

export function setMuted(value: boolean) {
  muted = value;
}

export function isMuted() {
  return muted;
}

export function playBuzzIndex(index: number): void {
  if (muted) return;
  const a = audio();
  if (!a) return;
  if (a.ctx.state !== "running") {
    void a.ctx.resume();
    return; // not allowed to make noise yet
  }
  BUZZ_SOUNDS[index % BUZZ_COUNT].play(a.ctx, a.master, a.ctx.currentTime + 0.01);
}
