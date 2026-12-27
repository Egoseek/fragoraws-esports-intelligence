import { PARTS, type PartName } from "@/lib/robot/score";
import { PICTURE, type Page } from "./robot-page";
import type { Scene } from "@/lib/robot/scene";

/**
 * A sound card without a computer around it. It plays nothing, but it knows at every moment which places of the original
 * sound can be heard, and how loud. Its clock and the timers of the page run with the pictures of the test.
 */

/** Milliseconds since the start. */
let clock = 0;
let timers: { id: number; at: number; every?: number; call: () => void }[] = [];
let ids = 0;
const later = (call: () => void, ms: number, every?: number) => {
  timers.push({ id: ++ids, at: clock + ms, every, call });
  return ids;
};
const stop = (id: number) => void (timers = timers.filter((t) => t.id !== id));

type Event = { at: number; kind: "set" | "line" | "near" | "curve"; to: number; soft?: number; curve?: Float32Array; ms?: number };
class Param {
  events: Event[] = [];
  start: number;
  constructor(start = 0) {
    this.start = start;
  }
  setValueAtTime(to: number, at: number) {
    return this.add({ at, kind: "set", to });
  }
  linearRampToValueAtTime(to: number, at: number) {
    return this.add({ at, kind: "line", to });
  }
  setTargetAtTime(to: number, at: number, soft: number) {
    return this.add({ at, kind: "near", to, soft });
  }
  setValueCurveAtTime(curve: Float32Array, at: number, ms: number) {
    for (const e of this.events) if (e.kind === "curve" && e.at < at + ms && e.at + e.ms! > at + 1e-6) throw new Error("Two curves at the same time");
    return this.add({ at, kind: "curve", to: curve[curve.length - 1], curve, ms });
  }
  cancelScheduledValues(from: number) {
    this.events = this.events.filter((e) => e.at < from);
    return this;
  }
  add(e: Event) {
    this.events.push(e);
    this.events.sort((a, b) => a.at - b.at);
    return this;
  }
  /** The value at a moment. */
  now(t: number): number {
    let [value, since] = [this.start, 0];
    let goes: Event | undefined;
    const at = (until: number) => (goes?.kind === "near" ? goes.to + (value - goes.to) * Math.exp(-(until - goes.at) / goes.soft!) : value);
    for (const e of this.events) {
      if (e.kind === "line") {
        if (t < e.at) return at(since) + ((e.to - at(since)) * (t - since)) / (e.at - since);
      } else if (e.at > t) break;
      const before = at(e.at);
      if (e.kind === "curve" && t < e.at + e.ms!) return e.curve![Math.round(((t - e.at) / e.ms!) * (e.curve!.length - 1))];
      value = e.kind === "near" ? before : e.to;
      goes = e.kind === "near" ? e : undefined;
      since = e.at;
    }
    return at(t);
  }
}

class Block {
  to?: Block;
  gain?: Param;
  connect(to: Block) {
    return (this.to = to);
  }
  /** How much of it leaves the computer. */
  level(t: number): number {
    return (this.gain?.now(t) ?? 1) * (this.to?.level(t) ?? 1);
  }
}
class Gain extends Block {
  gain: Param;
  constructor(_: unknown, { gain }: { gain: number }) {
    super();
    this.gain = new Param(gain);
  }
}
class Filter extends Block {
  frequency = new Param(1000);
}
class Panner extends Block {
  pan: number;
  constructor(_: unknown, { pan }: { pan: number }) {
    super();
    this.pan = pan;
  }
}
type Options = { length: number; numberOfChannels: number; sampleRate: number };
class Sound {
  name?: PartName;
  back = false;
  length: number;
  numberOfChannels = 2;
  sampleRate: number;
  constructor({ length, sampleRate }: Options) {
    [this.length, this.sampleRate] = [length, sampleRate];
  }
  get duration() {
    return this.length / this.sampleRate;
  }
  getChannelData() {
    // The only thing that the app does with the samples is to turn them around, and then the name goes along.
    [from.name, from.back] = [this.name, !this.back];
    return new Float32Array(1);
  }
  copyToChannel() {
    Object.assign(this, from);
  }
}
const from: { name?: PartName; back: boolean } = { back: false };

class Source extends Block {
  buffer: Sound;
  playbackRate: Param;
  since = Infinity;
  until = Infinity;
  offset = 0;
  constructor(_: unknown, { buffer, playbackRate }: { buffer: Sound; playbackRate: number }) {
    super();
    this.buffer = buffer;
    this.playbackRate = new Param(playbackRate);
    sources.push(this);
  }
  start(at: number, offset: number, long = Infinity) {
    if (offset < 0 || at < 0 || offset > this.buffer.duration) throw new Error(`Starts outside of the sound: ${offset}`);
    [this.since, this.offset] = [at, offset];
    this.until = at + Math.min(long, this.buffer.duration - offset) / this.playbackRate.start;
  }
  stop(at: number) {
    this.until = Math.min(this.until, at);
  }
  /** The place in the original sound. */
  place(t: number): number {
    let [at, since, rate] = [this.offset, this.since, this.playbackRate.start];
    for (const e of this.playbackRate.events) {
      if (e.at > t) break;
      [at, since, rate] = [at + (e.at - since) * rate, e.at, e.to];
    }
    at += (t - since) * rate;
    return PARTS[this.buffer.name!].from + (this.buffer.back ? this.buffer.duration - at : at);
  }
  get kind() {
    // film: right into the volume of the robot. hit: with a side. hold: through the filters.
    const next = this.to!.to!;
    return next instanceof Panner ? "hit" : next.to instanceof Filter ? "hold" : "film";
  }
}
let sources: Source[] = [];

/** The sound card runs only while it is needed, and it takes a moment until it does. */
class Card {
  static made: Card[] = [];
  static needs = 60;
  currentTime = 0;
  state = "suspended";
  wants = false;
  baseLatency = 0.01;
  outputLatency = 0.02;
  destination = new Block();
  constructor() {
    Card.made.push(this);
    void this.resume();
  }
  async resume() {
    this.wants = true;
    later(() => this.wants && (this.state = "running"), Card.needs);
  }
  async suspend() {
    this.wants = false;
    this.state = "suspended";
  }
}

const allowed = { hasBeenActive: true };
Object.defineProperty(globalThis, "navigator", { value: { userActivation: allowed }, configurable: true });
Object.assign(globalThis, {
  AudioContext: Card,
  AudioBuffer: Sound,
  GainNode: Gain,
  BiquadFilterNode: Filter,
  StereoPannerNode: Panner,
  AudioBufferSourceNode: Source,
  OfflineAudioContext: class {
    async decodeAudioData(file: ArrayBuffer) {
      const [view, all] = [new DataView(file), (file.byteLength - 44) / 4];
      const sound = new Sound({ length: all, numberOfChannels: 2, sampleRate: view.getUint32(24, true) });
      // The files are told apart by their length and their samples.
      sound.name = names.find((name) => sums.get(name) === sumOf(file));
      return sound;
    }
  },
});
Object.assign(window, { setTimeout: later, setInterval: (call: () => void, ms: number) => later(call, ms, ms), clearTimeout: stop });
Object.assign(globalThis, { clearInterval: stop, clearTimeout: stop });
performance.now = () => clock;

const names = Object.keys(PARTS) as PartName[];
const sumOf = (file: ArrayBuffer) => new Uint8Array(file).reduce((sum, v, i) => (sum * 31 + v * (i % 7)) >>> 0, 0);
const sums = new Map<PartName, number>();
for (const name of names) sums.set(name, sumOf(await (await fetch(`/robot/sound/${name}.wav`)).arrayBuffer()));

export type Heard = { kind: "film" | "hold" | "hit"; part: PartName; place: number; level: number; id: number };

/** Everything that is loaded gets its turn. */
const turn = async () => {
  for (let i = 0; i < 6; i++) await new Promise((next) => setImmediate(next));
};

export const card = {
  /** Before the first click, a browser plays nothing. */
  allow: (yes: boolean) => void (allowed.hasBeenActive = yes),
  /** So many milliseconds pass until its clock runs. */
  needs: (ms: number) => void (Card.needs = ms),
  runs: () => Card.made.some(({ state }) => state === "running"),
  /** Everything that was started since the last `clear`. */
  started: () => sources.map((s) => ({ kind: s.kind, part: s.buffer.name!, back: s.buffer.back, from: s.offset, rate: s.playbackRate.start, at: s.since, until: s.until })),
  clear: () => void (sources = []),
  /** What can be heard now. */
  heard(): Heard[] {
    const audio = Card.made[0];
    if (audio?.state !== "running") return [];
    const t = audio.currentTime;
    return sources.flatMap((s, id) => {
      const level = t >= s.since && t < s.until ? s.level(t) : 0;
      return level > 0.004 ? [{ kind: s.kind, part: s.buffer.name!, place: s.place(t), level, id } as Heard] : [];
    });
  },
  /** So many milliseconds pass, also when the page draws nothing. */
  go(ms: number) {
    clock += ms;
    for (const audio of Card.made) if (audio.state === "running") audio.currentTime += ms / 1000;
    for (const t of [...timers].sort((a, b) => a.at - b.at)) {
      if (t.at > clock || !timers.includes(t)) continue;
      if (t.every) t.at += t.every;
      else stop(t.id);
      t.call();
    }
  },
  turn,
};

/** So much time passes with the same work. `each`: what is heard with every picture. */
export function play(page: Page, scene: Scene | ((ms: number) => Scene), ms: number, each?: (heard: Heard[], ms: number) => void) {
  for (let t = 0; t < ms; t += PICTURE) {
    const now = typeof scene === "function" ? scene(t) : scene;
    card.go(PICTURE);
    page.show(now, now.life === "paused" ? 0 : PICTURE);
    each?.(card.heard(), t);
  }
}
