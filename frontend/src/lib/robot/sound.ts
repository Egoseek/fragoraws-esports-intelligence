import { createConductor, type Sight } from "./conductor";
import type { Scene } from "./scene";
import { CLOSES, ENDS, HITS, HOLDS, PART_NAMES, PARTS, TAIL, type Cut, type HitName, type PartName } from "./score";
import { soundIsOn } from "./sound-switch";

/**
 * Plays what the conductor says, with the parts of the original sound. While the long film plays, its sound runs with
 * the pictures and is checked against them again and again. While the hands hold something, short pieces go over into
 * each other without an end, each time a little different.
 */

/** The volume of everything. */
const LEVEL = 0.55;
/** Seconds between the picture and its sound before it goes a little faster or slower, and before it jumps. */
const NEAR = 0.045;
const FAR = 0.15;
/** So little that no tone sounds higher or lower. */
const TUNE = 0.015;
/** The next part of the film is prepared so many seconds before it begins, and the pieces of a hold. A busy page must not make a gap. */
const SOON = 0.2;
const AHEAD = 0.8;
/** Seconds in which one part of the film goes over into the next one. Both have the same sound there. */
const JOIN = 0.03;
/** Without a new picture for so many milliseconds, nothing is heard: the page is hidden, or something lies above it. */
const ALONE = 400;

/* ───────────── the browser ───────────── */

type Parts = Record<PartName, AudioBuffer>;
let loading: Promise<Parts> | undefined;
/** The parts are loaded once, and again after an error. */
function loadParts(): Promise<Parts> {
  loading ??= (async () => {
    const reader = new OfflineAudioContext(2, 1, 48_000);
    const all = PART_NAMES.map(async (name) => {
      const answer = await fetch(`/robot/sound/${name}.wav`);
      if (!answer.ok) throw new Error(`The sound "${name}" is missing (${answer.status}).`);
      return [name, await reader.decodeAudioData(await answer.arrayBuffer())] as const;
    });
    return Object.fromEntries(await Promise.all(all)) as Parts;
  })().catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

const turned = new WeakMap<AudioBuffer, AudioBuffer>();
/** The same sound from its end to its start. */
function backwards(buffer: AudioBuffer): AudioBuffer {
  let back = turned.get(buffer);
  if (!back) {
    back = new AudioBuffer({ length: buffer.length, numberOfChannels: buffer.numberOfChannels, sampleRate: buffer.sampleRate });
    for (let i = 0; i < buffer.numberOfChannels; i++) back.copyToChannel(buffer.getChannelData(i).slice().reverse(), i);
    turned.set(buffer, back);
  }
  return back;
}

/** All robots share one of these. A browser lets a page make a sound only after the first click or key. */
let context: AudioContext | undefined;
let touched = false;
const mayPlay = () => navigator.userActivation?.hasBeenActive ?? touched;
/** The robots that can be heard. Without one, the computer has nothing to do. */
const awake = new Set<object>();

/* ───────────── a robot ───────────── */

const curve = (shape: (t: number) => number) => Float32Array.from({ length: 33 }, (_, i) => shape(i / 32));
/** Two pieces that go over into each other like this are together as loud as one. */
const [RISE, FALL] = [curve((t) => Math.sin((t * Math.PI) / 2)), curve((t) => Math.cos((t * Math.PI) / 2))];

const partOf = ([from, to]: Cut) => PART_NAMES.find((name) => from >= PARTS[name].from && to <= PARTS[name].to + TAIL)!;

/** Seconds from the start of a part. A browser refuses a place before that, even if it is only a rounding error. */
const placeIn = (part: PartName, place: number) => Math.max(0, place - PARTS[part].from);

/** A part that plays with the film. At the moment `since`, it is at `place`. */
type Voice = { source: AudioBufferSourceNode; gain: GainNode; part: PartName; place: number; since: number; rate: number; next?: Voice; closes?: boolean };
const placeOf = (v: Voice, t: number) => v.place + (t - v.since) * v.rate;

function createDesk(audio: AudioContext) {
  const master = new GainNode(audio, { gain: 0 });
  const bed = new GainNode(audio, { gain: 0 });
  const low = new BiquadFilterNode(audio, { type: "lowpass", frequency: 5000, Q: 0.5 });
  const high = new BiquadFilterNode(audio, { type: "highpass", frequency: 160, Q: 0.7 });
  bed.connect(low).connect(high).connect(master).connect(audio.destination);
  return { audio, master, bed, low, high };
}

export function createSound(random: () => number = Math.random) {
  const conductor = createConductor();
  let parts: Parts | undefined;
  let desk: ReturnType<typeof createDesk> | undefined;
  /** The long film, and the end of an analysis, which goes on without the film. */
  let film: Voice | undefined;
  let end: Voice | undefined;
  /** An end that begins as soon as the clock of the sound runs. */
  let due: number | undefined;
  /** Until this moment something can be heard. */
  let busy = 0;
  let asleep = true;
  /** The clock of the sound stops a moment after the last sound. When the page is closed, the end may still go on. */
  let [stops, rings] = [0, 0];
  /** When the next piece of a hold begins, and which one was the last. */
  let [next, piece] = [0, -1];
  /** What the hold is set to: its volume, and which tones go through. */
  const set = { level: 0, low: 0, high: 0 };
  const turns: Partial<Record<HitName, number>> = {};
  let seen = 0;
  /** The parts are on their way. */
  let asked = false;

  const now = () => desk!.audio.currentTime;
  /** So many seconds pass until the sound leaves the computer. */
  const way = () => Math.min(0.3, desk!.audio.outputLatency || desk!.audio.baseLatency || 0);

  /** Everything gets silent, and then the clock of the sound stands still. */
  function hush(soft: number) {
    if (asleep || !desk) return;
    asleep = true;
    const { audio, master } = desk;
    master.gain.setTargetAtTime(0, audio.currentTime, soft);
    clearTimeout(stops);
    stops = window.setTimeout(() => {
      awake.delete(conductor);
      if (!awake.size) void audio.suspend();
    }, soft * 8000);
  }
  function wake() {
    if (!asleep || !desk) return;
    asleep = false;
    clearTimeout(stops);
    awake.add(conductor);
    void desk.audio.resume();
    desk.master.gain.setTargetAtTime(LEVEL, now(), 0.03);
  }

  function voice(part: PartName, place: number, since: number, rate = 1): Voice {
    const source = new AudioBufferSourceNode(desk!.audio, { buffer: parts![part], playbackRate: rate });
    const gain = new GainNode(desk!.audio, { gain: 0 });
    source.connect(gain).connect(desk!.master);
    source.start(since, placeIn(part, place));
    return { source, gain, part, place, since, rate };
  }
  function fade(v: Voice | undefined, soft: number, after = 0) {
    if (!v) return;
    const t = now() + after;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setTargetAtTime(0, t, soft);
    v.source.stop(t + soft * 8);
    fade(v.next, soft, after);
  }

  /** The sound of the long film, as far as `until`. */
  function follow(at: number, until: number, soft: number) {
    const t = now();
    const place = at + way();
    if (film?.next && t >= film.next.since) film = film.next;
    const off = film ? placeOf(film, t) - place : Infinity;
    if (!film || Math.abs(off) > FAR) {
      fade(film, 0.03);
      film = undefined;
      if (place > until - 0.05) return;
      film = voice(PART_NAMES.find((name) => place < PARTS[name].to)!, place, t);
      film.gain.gain.setTargetAtTime(1, t, soft);
    } else if (!film.next) {
      const rate = Math.abs(off) > NEAR ? 1 - Math.sign(off) * TUNE : off * (1 - film.rate) > 0 ? film.rate : 1;
      if (rate !== film.rate) {
        [film.place, film.since, film.rate] = [placeOf(film, t), t, rate];
        film.source.playbackRate.setValueAtTime(rate, t);
      }
    }
    const { to } = PARTS[film.part];
    const left = (Math.min(until, to) - placeOf(film, t)) / film.rate;
    if (left > SOON || film.next || film.closes) return;
    const when = t + Math.max(0, left);
    if (until > to) {
      film.next = voice(PART_NAMES[PART_NAMES.indexOf(film.part) + 1], placeOf(film, when), when, film.rate);
      film.next.gain.gain.setValueAtTime(0, when).linearRampToValueAtTime(1, when + JOIN);
      film.gain.gain.setValueAtTime(1, when).linearRampToValueAtTime(0, when + JOIN);
      film.source.stop(when + JOIN);
    } else if (until < to) {
      film.closes = true;
      film.gain.gain.setTargetAtTime(0, when, 0.01);
    }
  }

  /** What the hands hold, one piece after another. */
  function hold(act: keyof typeof HOLDS, level: number, part: number) {
    const { audio, bed, low, high } = desk!;
    const t = now();
    const { pieces, above } = HOLDS[act];
    const to = { level, low: 3200 * (11_000 / 3200) ** part, high: above };
    if (Math.abs(to.level - set.level) > 0.02) bed.gain.setTargetAtTime((set.level = to.level), t, 0.12);
    if (Math.abs(Math.log(to.low / (set.low || 1))) > 0.05) low.frequency.setTargetAtTime((set.low = to.low), t, 0.3);
    if (to.high !== set.high) high.frequency.setTargetAtTime((set.high = to.high), t, 0.3);
    for (next = Math.max(next, t); next < t + AHEAD; ) {
      const which = (Math.max(0, piece) + 1 + Math.floor(random() * (pieces.length - 1))) % pieces.length;
      piece = which;
      const back = random() < 0.5;
      const rate = 0.95 + 0.1 * random();
      const [start, stop] = pieces[which];
      const from = start + (stop - start) * 0.12 * random();
      const long = (stop - from) / rate;
      const soft = Math.min(0.3, long * 0.45);
      const name = partOf(pieces[which]);
      const buffer = back ? backwards(parts![name]) : parts![name];
      const source = new AudioBufferSourceNode(audio, { buffer, playbackRate: rate });
      const gain = new GainNode(audio, { gain: 0 });
      source.connect(gain).connect(bed);
      gain.gain.setValueCurveAtTime(RISE, next, soft);
      gain.gain.setValueCurveAtTime(FALL, next + long - soft, soft);
      source.start(next, back ? Math.max(0, buffer.duration - placeIn(name, stop)) : placeIn(name, from), stop - from);
      next += long - soft;
    }
  }
  function letGo(soft: number, after = 0) {
    if (!set.level) return;
    set.level = 0;
    desk!.bed.gain.setTargetAtTime(0, now() + after, soft);
  }

  function strike(of: HitName, pan: number, by: number) {
    const { audio, master } = desk!;
    const { cuts, level, rate = 1 }: { cuts: readonly Cut[]; level: number; rate?: number } = HITS[of];
    const turn = (turns[of] = ((turns[of] ?? -1) + 1) % cuts.length);
    const cut = cuts[turn];
    const speed = rate * (0.97 + 0.06 * random());
    const t = now();
    const long = (cut[1] - cut[0]) / speed;
    const out = Math.min(0.08, long * 0.4);
    const part = partOf(cut);
    const source = new AudioBufferSourceNode(audio, { buffer: parts![part], playbackRate: speed });
    const gain = new GainNode(audio, { gain: 0 });
    source.connect(gain).connect(new StereoPannerNode(audio, { pan })).connect(master);
    gain.gain.setValueAtTime(0, t).linearRampToValueAtTime(level * by, t + 0.005);
    gain.gain.setValueAtTime(level * by, t + long - out).linearRampToValueAtTime(0, t + long);
    source.start(t, placeIn(part, cut[0]), cut[1] - cut[0]);
    busy = Math.max(busy, t + long + way());
  }

  /** The end of the analysis. When the film is already there, its sound just goes on. */
  function finish(from: number) {
    const t = now();
    const playing = film?.next ?? film;
    const place = playing ? placeOf(playing, t) : Infinity;
    if (playing?.part === "completion" && Math.abs(place - way() - from) < FAR && !(playing.closes && place >= CLOSES)) {
      // It was about to stop before the last notes.
      if (playing.closes) playing.gain.gain.cancelScheduledValues(t);
      end = playing;
    } else {
      fade(film, playing?.closes ? 0.008 : 0.05);
      end = voice("completion", from, t);
      end.gain.gain.setTargetAtTime(1, t, 0.03);
    }
    film = undefined;
    busy = Math.max(busy, t + (ENDS - placeOf(end, t)) / end.rate + way());
  }

  return {
    /** The robot is on the page, until the returned function is called. */
    attach(): () => void {
      if (typeof AudioContext === "undefined") return () => {};
      conductor.join();
      clearTimeout(rings);
      asked = false;
      const touch = () => void (touched = true);
      const hide = () => document.hidden && !end && hush(0.04);
      window.addEventListener("pointerdown", touch);
      window.addEventListener("keydown", touch);
      document.addEventListener("visibilitychange", hide);
      const watch = window.setInterval(() => !end && performance.now() - seen > ALONE && hush(0.04), ALONE / 2);
      return () => {
        window.removeEventListener("pointerdown", touch);
        window.removeEventListener("keydown", touch);
        document.removeEventListener("visibilitychange", hide);
        clearInterval(watch);
        if (!desk) return;
        fade(film, 0.05);
        film = undefined;
        letGo(0.05);
        // The report opens as soon as it is ready, and the last notes are heard there.
        const rest = end ? busy - now() : 0;
        if (rest > 0 && !asleep) rings = window.setTimeout(() => hush(0.02), rest * 1000);
        else hush(0.05);
      };
    },

    /** One picture later. `dt`: milliseconds since the last one, 0 in a pause. */
    step(dt: number, scene: Scene, sight: Sight) {
      const music = conductor.step(dt, scene, sight);
      seen = performance.now();
      if (typeof AudioContext === "undefined") return;
      if (!soundIsOn()) {
        // An end that nobody has heard does not come later.
        if (desk) fade(end, 0.04);
        end = due = undefined;
        return hush(0.04);
      }
      if (!parts) {
        // Without them the analysis is silent. The page itself says everything, too.
        if (!asked) loadParts().then((all) => (parts = all), () => undefined);
        asked = true;
        return;
      }
      if (!desk) {
        if (!mayPlay() || (!music.main && !music.hits.length && music.ending === undefined)) return;
        desk = createDesk((context ??= new AudioContext()));
      }
      if (music.still) return hush(0.03);

      const t = now();
      const { main } = music;
      if (music.fresh) {
        fade(end, 0.04);
        end = due = undefined;
      }
      if (end && t > busy) end = undefined;
      due = music.ending ?? due;
      if (main || music.hits.length || due !== undefined) wake();
      // It takes a moment until the clock runs. What was begun before that would come all at once.
      if (desk.audio.state !== "running") return;
      if (main) busy = Math.max(busy, t + 0.6);
      if (due !== undefined) finish(due);
      due = undefined;
      if (main?.of === "film") {
        follow(main.at, main.until, set.level ? 0.1 : 0.015);
        // One comes in before the other one goes out, so there is no hole between them.
        letGo(0.1, 0.07);
      } else {
        fade(film, 0.1, main ? 0.07 : 0);
        film = undefined;
        if (main) hold(main.act, main.level, music.part);
        else letGo(0.25);
      }
      for (const { of, pan, level } of music.hits) strike(of, pan, level);
      if (!main && t > busy) hush(0.05);
    },
  };
}
export type Sound = ReturnType<typeof createSound>;
