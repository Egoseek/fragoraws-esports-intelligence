import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import { CUES, type Cue, type Scene } from "@/lib/robot/scene";
import { CLOSES, HITS, HOLDS, PARTS, SENDS, TAIL, type Cut } from "@/lib/robot/score";
import { turnSound } from "@/lib/robot/sound-switch";
import { createPage, type Page } from "./robot-page";
import { card, play, type Heard } from "./sound-card";

let run = 1000;
const working = (cue: Cue, part?: number): Scene => ({ run, life: "working", cue, part });
const done = (): Scene => ({ run, life: "done" });
/** The first of the two last notes. */
const NOTES = 10.95;

/** Listens to a whole analysis. */
function listen(page: Page) {
  const notes = new Set<number>();
  const places = { film: [] as number[], completion: [] as number[] };
  let [time, silent, longest] = [0, 0, 0];
  let begins: number | undefined;
  return {
    /** How often the last notes were played. */
    notes: () => notes.size,
    /** When they were heard, in milliseconds since the start. */
    begins: () => begins,
    /** The longest silence, in milliseconds. */
    longest: () => longest,
    places,
    pass(scene: Scene | ((ms: number) => Scene), ms: number, each?: (heard: Heard[]) => void) {
      play(page, scene, ms, (heard) => {
        time += 1000 / 60;
        const loud = heard.reduce((sum, { level }) => sum + level, 0);
        silent = loud > 0.1 ? 0 : silent + 1000 / 60;
        longest = Math.max(longest, silent);
        for (const { kind, part, place, level, id } of heard) {
          if (level < 0.05) continue;
          if (part === "completion" && place > NOTES && place < NOTES + 0.05) {
            notes.add(id);
            begins ??= time;
          }
          if (part === "completion") places.completion.push(time);
          if (kind === "film") places.film.push(place);
        }
        each?.(heard);
      });
    },
  };
}
async function start(options?: Parameters<typeof createPage>[0]) {
  run++;
  card.clear();
  const page = await createPage(options);
  // The first picture asks for the parts of the sound.
  play(page, { run, life: "ready" }, 20);
  await card.turn();
  return { page, ear: listen(page) };
}

beforeEach(() => {
  card.allow(true);
  card.needs(60);
  turnSound(true);
});

describe("the parts of the sound", () => {
  it("are as long as the score says", () => {
    for (const [name, { from, to }] of Object.entries(PARTS)) {
      const file = readFileSync(new URL(`../public/robot/sound/${name}.wav`, import.meta.url));
      assert.equal(file.toString("latin1", 0, 4) + file.toString("latin1", 8, 12), "RIFFWAVE");
      assert.deepEqual([file.readUInt16LE(22), file.readUInt32LE(24), file.readUInt16LE(34)], [2, 48_000, 16]);
      assert.ok(Math.abs((file.length - 44) / 4 / 48_000 - (to + TAIL - from)) < 0.001, name);
    }
  });

  it("follow each other without a hole, and nothing but the end comes from the last part", () => {
    const all = Object.values(PARTS);
    for (let i = 1; i < all.length; i++) assert.equal(all[i].from, all[i - 1].to);
    const cuts: Cut[] = [...Object.values(HITS).flatMap(({ cuts }) => cuts as readonly Cut[]), ...Object.values(HOLDS).flatMap(({ pieces }) => pieces)];
    for (const [from, to] of cuts) assert.ok(from < to && all.slice(0, 3).some((part) => from >= part.from && to <= part.to + TAIL), `${from}`);
  });
});

describe("the sound", () => {
  it("runs with the pictures of the film, and each part of it is heard once", async () => {
    const { page, ear } = await start();
    let looks = 0;
    const film = page.films.performance;
    const each = (heard: Heard[]) => {
      const own = heard.filter(({ kind, level }) => kind === "film" && level > 0.3);
      if (film.paused || !(Number(film.style.opacity) > 0) || film.playbackRate !== 1) return;
      // It leaves the computer 20 milliseconds later.
      for (const { place } of own) assert.ok(Math.abs(place - 0.02 - film.currentTime) < 0.06, `${place} at ${film.currentTime}`);
      looks += own.length;
    };
    ear.pass(working(CUES.rounds), 2600, each);
    ear.pass(working(CUES.players), 6500, each);
    ear.pass(working(CUES.result), 1500, each);
    assert.equal(ear.notes(), 0);
    ear.pass(done(), 4000, each);
    assert.ok(looks > 600, `${looks} pictures`);
    assert.equal(ear.notes(), 1);
    const [first, ...others] = card.started().filter(({ kind }) => kind === "film");
    assert.deepEqual([first, ...others].map(({ part }) => part), ["activation", "processing", "comparison", "completion"]);
    // The film begins with silence, and before that there is nothing.
    assert.ok(card.started()[0] === first || card.started()[0].at >= first.at);
    assert.equal(card.runs(), false);
  });

  it("is silent while the robot waits, and begins with its hands, at whatever moment it gets work", async () => {
    for (let at = 0; at < 12; at += 0.7) {
      const { page, ear } = await start();
      ear.pass({ run, life: "ready" }, 300 + at * 1000, (heard) => assert.ok(heard.every(({ level }) => level < 0.01), `after ${at} seconds`));
      assert.equal(page.seen().at(-1)?.name, "idle");
      assert.equal(card.started().length, 0);
      ear.pass(working(CUES.rounds), 4000);
      const all = card.started();
      const first = all.find(({ kind }) => kind === "film");
      assert.equal(first?.part, "activation");
      assert.ok(all.every((one) => one.at >= first!.at), `something is heard before the hands move, after ${at} seconds`);
    }
  });

  it("has no end and no hole in long work, and is never twice the same", async () => {
    const { ear } = await start();
    const each = (heard: Heard[]) => assert.ok(heard.every(({ part }) => part !== "completion"));
    ear.pass(working(CUES.rounds), 1000, each);
    for (const cue of [CUES.situations, CUES.profiles]) ear.pass((ms) => working(cue, ms / 10_000), 10_000, each);
    for (const cue of [CUES.players, CUES.maps, CUES.form]) ear.pass((ms) => working(cue, ms / 10_000), 10_000, each);
    ear.pass(working(CUES.writing), 70_000, each);
    assert.ok(ear.longest() < 120, `${ear.longest()} ms of silence`);
    const pieces = card.started().filter(({ kind }) => kind === "hold");
    assert.ok(pieces.length > 200, `${pieces.length}`);
    assert.equal(new Set(pieces.map(({ part, back, from, rate }) => `${part} ${back} ${from} ${rate}`)).size, pieces.length);
    // Each piece begins before the last one is over.
    pieces.forEach((p, i) => i && assert.ok(p.at < pieces[i - 1].until + 1e-6 || p.at - pieces[i - 1].until > 1, `${i}`));
    ear.pass(done(), 5000);
    assert.equal(ear.notes(), 1);
    // Every part of the film was heard only once.
    const film = card.started().filter(({ kind }) => kind === "film");
    assert.deepEqual(film.map(({ part }) => part), ["activation", "processing", "comparison", "completion"]);
  });

  it("ends at once when the report is there early", async () => {
    for (const early of [150, 900, 3000, 5000]) {
      const { ear } = await start();
      ear.pass(working(CUES.rounds), early);
      assert.equal(ear.places.completion.length, 0);
      ear.pass(done(), 6000);
      assert.equal(ear.notes(), 1, `${early} ms`);
      const wait = ear.places.completion[0] - early;
      assert.ok(wait < 60, `the end begins ${wait} ms after the report`);
      assert.ok(ear.begins()! - early < (NOTES - SENDS) * 1000 + 100);
    }
  });

  it("has one end, no matter when the work is over", async () => {
    // The hands let go for three seconds. The work ends at many moments of that, and with every picture around the last notes.
    const moments = [...Array.from({ length: 33 }, (_, i) => i * 140), ...Array.from({ length: 36 }, (_, i) => 1700 + (i * 1000) / 60)];
    for (const more of moments) {
      const { ear } = await start();
      ear.pass(working(CUES.players), 9300);
      ear.pass(working(CUES.result), more);
      assert.equal(ear.notes(), 0, `${more} ms`);
      ear.pass(done(), 5000);
      assert.equal(ear.notes(), 1, `${more} ms`);
      assert.ok(ear.begins()! - 9300 - more < 2150, `${more} ms: the notes come after ${ear.begins()! - 9300 - more} ms`);
    }
  });

  it("plays the last notes only when everything is done, also when the hands have already let go", async () => {
    const { ear } = await start();
    ear.pass(working(CUES.players), 10_000);
    ear.pass(working(CUES.result), 9000);
    assert.equal(ear.notes(), 0);
    const before = ear.places.completion.length;
    ear.pass(done(), 3000);
    assert.equal(ear.notes(), 1);
    assert.ok(before > 0 && ear.begins()! < 19_300, `${ear.begins()}`);
  });

  it("stands still in a pause, and goes on from the same place", async () => {
    const { page, ear } = await start();
    ear.pass(working(CUES.rounds), 1500);
    const paused: Scene = { run, life: "paused", cue: CUES.rounds };
    ear.pass(paused, 600);
    const count = card.started().length;
    assert.equal(card.runs(), false);
    ear.pass(paused, 60_000, (heard) => assert.equal(heard.length, 0));
    assert.equal(card.started().length, count);
    ear.pass(working(CUES.rounds), 300);
    const now = card.heard().find(({ kind, level }) => kind === "film" && level > 0.3)!;
    assert.ok(Math.abs(now.place - page.films.performance.currentTime) < 0.09, `${now.place}`);
    ear.pass(working(CUES.maps), 9000);
    ear.pass(paused, 10_000);
    ear.pass(working(CUES.maps), 2000);
    assert.ok(card.heard().some(({ kind }) => kind === "hold"));
    assert.equal(ear.notes(), 0);
  });

  it("fades quickly when the reader stops the work or closes the page, and never plays the end", async () => {
    for (const ms of [1200, 6000, 14_000]) {
      const { page } = await start();
      play(page, working(CUES.maps), ms);
      page.close();
      card.go(450);
      assert.equal(card.heard().length, 0);
      card.go(300);
      assert.equal(card.runs(), false);
      assert.ok(card.started().every(({ part }) => part !== "completion"));
    }
  });

  it("sinks when it did not work, and begins anew with the next try", async () => {
    const { ear } = await start();
    ear.pass(working(CUES.writing), 12_000);
    const before = card.started().length;
    ear.pass({ run, life: "failed" }, 5000);
    const after = card.started().slice(before).filter(({ kind }) => kind !== "hold");
    assert.deepEqual(after.map(({ kind, rate }) => [kind, rate < 0.8]), [["hit", true]]);
    assert.equal(card.runs(), false);
    assert.equal(ear.notes(), 0);
    run++;
    ear.pass(working(CUES.rounds), 1000);
    assert.ok(card.heard().some(({ kind, part }) => kind === "film" && part === "activation"));
    ear.pass(done(), 5000);
    assert.equal(ear.notes(), 1);
  });

  it("has one end for every analysis, and none when the reader looks back", async () => {
    const { ear } = await start();
    for (let i = 1; i <= 3; i++) {
      run++;
      ear.pass(working(CUES.maps), 3000);
      ear.pass(done(), 4000);
      ear.pass({ run, life: "review" }, 3000, (heard) => assert.equal(heard.length, 0));
      ear.pass(done(), 3000, (heard) => assert.equal(heard.length, 0));
      assert.equal(ear.notes(), i);
    }
  });

  it("cuts the end of the last analysis when the next one begins", async () => {
    const { ear } = await start();
    ear.pass(working(CUES.maps), 3000);
    ear.pass(done(), 500);
    run++;
    ear.pass(working(CUES.rounds), 4000);
    assert.equal(ear.notes(), 0);
  });

  it("lets the last notes go on when the report opens, and then it is silent", async () => {
    const { page, ear } = await start();
    ear.pass(working(CUES.writing), 12_000);
    ear.pass(done(), 1000);
    page.close();
    let notes = 0;
    for (let i = 0; i < 90; i++) {
      card.go(1000 / 60);
      if (card.heard().some(({ part, place }) => part === "completion" && place > CLOSES)) notes++;
    }
    assert.ok(notes > 20 || ear.notes() === 1);
    card.go(1500);
    card.go(300);
    assert.equal(card.runs(), false);
  });

  it("does not play later what happened while the screen was closed", async () => {
    const { page, ear } = await start();
    ear.pass(working(CUES.rounds), 1500);
    page.close();
    card.go(20_000);
    await page.open();
    ear.pass(working(CUES.form), 1500);
    assert.deepEqual(new Set(card.heard().map(({ kind }) => kind)), new Set(["hold"]));
    page.close();
    card.go(5000);
    await page.open();
    ear.pass(done(), 4000);
    assert.equal(ear.notes(), 0);
  });

  it("gives up the film on a slow computer, but not the work", async () => {
    const { ear } = await start({ power: 0.4 });
    ear.pass(working(CUES.rounds), 3000);
    ear.pass(working(CUES.maps), 25_000);
    // The film itself begins with 200 milliseconds of silence, and here they take longer.
    assert.ok(ear.longest() < 750, `${ear.longest()} ms of silence`);
    ear.pass(done(), 4000);
    assert.equal(ear.notes(), 1);
    // It does not jump back and forth to find its place.
    assert.ok(card.started().filter(({ kind }) => kind === "film").length < 9, `${card.started().filter(({ kind }) => kind === "film").length}`);
  });

  it("has no hole when the film stops for a moment", async () => {
    for (const at of [900, 1700, 4200, 6000]) {
      const { page, ear } = await start();
      const film = page.films.performance;
      ear.pass(working(CUES.maps), at);
      const before = ear.longest();
      const { go } = film;
      film.go = () => {};
      ear.pass(working(CUES.maps), 900);
      film.go = go;
      ear.pass(working(CUES.maps), 3000);
      assert.ok(ear.longest() <= Math.max(before, 200), `${ear.longest()} ms of silence at ${at}`);
    }
  });

  it("waits for the first click, and then begins where the work is", async () => {
    card.allow(false);
    const { page, ear } = await start();
    ear.pass(working(CUES.rounds), 1500);
    assert.equal(card.started().length, 0);
    card.allow(true);
    ear.pass(working(CUES.rounds), 300);
    const [first] = card.started();
    assert.ok(first.kind === "film" && first.from > 1.4, `${first.from}`);
    assert.ok(page.films.performance.currentTime > 1.7);
  });

  it("begins once, also when the sound card needs a moment", async () => {
    // The pages of the other tests are silent by now, so the sound card stands still.
    for (let i = 0; i < 12; i++) card.go(100);
    assert.equal(card.runs(), false);
    card.needs(600);
    const { ear } = await start();
    ear.pass(working(CUES.rounds), 2000);
    assert.deepEqual(card.started().map(({ kind }) => kind), ["film"]);
    assert.ok(card.started()[0].from > 0.5);
  });

  it("can be turned off, and is there again when it is turned on", async () => {
    const { ear } = await start();
    ear.pass(working(CUES.maps), 1500);
    turnSound(false);
    ear.pass(working(CUES.maps), 400);
    ear.pass(working(CUES.maps), 9000, (heard) => assert.equal(heard.length, 0));
    turnSound(true);
    ear.pass(working(CUES.maps), 500);
    assert.ok(card.heard().length > 0);
    turnSound(false);
    ear.pass(done(), 3000);
    turnSound(true);
    ear.pass(done(), 3000);
    assert.equal(ear.notes(), 0);
  });

  it("is silent as soon as the page draws nothing any more", async () => {
    const { ear } = await start();
    ear.pass(working(CUES.maps), 12_000);
    for (let i = 0; i < 12; i++) card.go(100);
    assert.equal(card.runs(), false);
    ear.pass(working(CUES.maps), 500);
    assert.ok(card.heard().length > 0);
  });

  it("has ticks for real progress, and none without it", async () => {
    const ticks = () => card.started().filter(({ kind, until, at }) => kind === "hit" && until - at < 0.1).length;
    const { ear } = await start();
    ear.pass(working(CUES.players), 14_000);
    const before = ticks();
    ear.pass(working(CUES.players), 5000);
    assert.equal(ticks(), before);
    ear.pass((ms) => working(CUES.maps, ms / 4000), 4000);
    assert.equal(ticks(), before + 7);
    ear.pass((ms) => working({ ...CUES.writing, beat: Math.floor(ms / 500) }), 5000);
    assert.equal(ticks(), before + 16);
  });

  it("is only a quiet background and the end for a reader who wants no motion", async () => {
    const { ear } = await start({ calm: true });
    ear.pass(working(CUES.writing), 8000);
    assert.ok(card.started().every(({ kind }) => kind !== "film"));
    assert.ok(ear.longest() < 200);
    ear.pass(done(), 3000);
    assert.equal(ear.notes(), 1);
  });
});

