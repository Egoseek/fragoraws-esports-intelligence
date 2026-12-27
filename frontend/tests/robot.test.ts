import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createEyes } from "@/lib/robot/eyes";
import { apart, chestSeen, COMPARED, FILM, FILMS, GATHERED, heldAt, PART, pictureAt, RELAXED, type Point, type Quad } from "@/lib/robot/film";
import { cueOf, CUES, percent, type Cue, type Scene } from "@/lib/robot/scene";
import { createPage, PICTURE, tracks, type Page } from "./robot-page";

const working = (cue: Cue, part?: number, run = 1): Scene => ({ run, life: "working", cue, part });
/** So much time passes with the same work. `each`: a look at every picture. */
function pass(page: Page, scene: Scene, ms: number, each?: () => void) {
  for (let t = 0; t < ms; t += PICTURE) {
    page.show(scene, scene.life === "paused" ? 0 : PICTURE);
    each?.();
  }
}
const top = (page: Page) => page.seen().at(-1)!.name;

describe("the films", () => {
  it("have a place for both eyes and for the chest in every picture, inside the part with the canvas", () => {
    for (const film of FILMS) {
      const { width, height, fps, frames } = tracks[film];
      assert.deepEqual([width, height, fps, frames.length], [FILM.w, FILM.h, 60, film === "performance" || film === "idle" ? 720 : 180]);
      for (const { open, chest, eyes } of frames) {
        assert.ok(open >= 0 && open <= 1);
        for (const [x, y] of [chest, ...eyes].flat()) assert.ok(x > PART.x && x < PART.x + PART.w && y > PART.y && y < PART.y + PART.h, `${film}: ${x}, ${y}`);
        // The left eye is on the left, and no display is upside down.
        assert.ok(eyes[0][1][0] < eyes[1][0][0] + 1);
        for (const [a, b, c] of [chest, ...eyes]) assert.ok(b[0] > a[0] && c[1] > b[1]);
      }
    }
  });

  it("have the same pose where one goes over into another one", () => {
    const same = (a: { film: (typeof FILMS)[number]; at: number }, b: typeof a) => apart(pictureAt(tracks[a.film], a.at), pictureAt(tracks[b.film], b.at));
    assert.ok(same({ film: "observe", at: 0 }, { film: "performance", at: GATHERED }) < 6);
    assert.ok(same({ film: "compare", at: 0 }, { film: "performance", at: COMPARED }) < 6);
    assert.ok(same({ film: "performance", at: 0 }, { film: "performance", at: RELAXED }) < 6);
    // The robot begins to wait where the long film ends, and it can wait again and again.
    assert.ok(same({ film: "idle", at: 0 }, { film: "performance", at: 0 }) < 1);
    assert.ok(same({ film: "idle", at: 0 }, { film: "idle", at: RELAXED }) < 1);
  });

  it("move calmly while the robot waits", () => {
    const { frames } = tracks.idle;
    let [most, turned] = [0, 0];
    frames.forEach((picture, i) => {
      most = Math.max(most, apart(picture, frames[(i + 1) % frames.length]));
      turned = Math.max(turned, apart(picture, frames[0]));
    });
    // It looks to both sides, and it needs its time for that.
    assert.ok(turned > 40 && most < 2, `${turned} pixels, ${most} from one picture to the next`);
    assert.ok(frames.some(({ open }) => open < 0.05), "it blinks");
  });

  it("hold the data of the left team on the left, of the right team on the right, and join it in the middle", () => {
    const [left, right] = heldAt("observe", 1).hands;
    assert.ok(left[0] < FILM.w / 2 - 300 && right[0] > FILM.w / 2 + 300);
    assert.deepEqual(heldAt("compare", 1).hands[0], heldAt("compare", 1).hands[1]);
    assert.deepEqual([chestSeen("observe", 1), chestSeen("compare", 1), chestSeen("performance", 8), chestSeen("performance", 11.5)], [1, 0, 0, 1]);
  });
});

describe("the words", () => {
  it("have not more than four letters in an eye, and not more than one short line on the chest", () => {
    const states = (["ready", "loading", "paused", "review", "done", "failed", "empty"] as const).map((life) => cueOf({ run: 1, life }));
    for (const { eyes, chest, short } of [...Object.values(CUES), ...states] as Cue[]) {
      for (const word of eyes ?? []) assert.match(word, /^[A-Z0-9%]{1,4}$/);
      assert.ok(chest.length <= 15 && (short ?? chest).length <= 10, chest);
    }
  });

  it("never round up to 100%", () => {
    assert.deepEqual([0, 0.004, 0.29, 0.5, 0.995, 0.99999, 1].map(percent), ["0%", "0%", "29%", "50%", "99%", "99%", "100%"]);
  });

  it("can be read long enough, give the place back to the pupils, and say once how far the work is", () => {
    const eyes = createEyes();
    const said: string[] = [];
    const times: Record<string, number> = {};
    for (let t = 0; t < 6000; t += PICTURE) {
      const now = eyes.step(PICTURE, working(CUES.players, Math.min(0.99, t / 6000)));
      const word = now ? `${now.left} ${now.right.endsWith("%") ? "%" : now.right}` : "";
      if (said.at(-1) !== word) said.push(word);
      if (now && now.written === 1 && now.gone === 0) times[word] = (times[word] ?? 0) + PICTURE;
    }
    assert.deepEqual(said, ["PLAY COMP", "", "PLAY %", ""]);
    for (const ms of Object.values(times)) assert.ok(ms > 900 && ms < 1400, `${ms} ms`);
  });

  it("never name a percent when nobody can count the work, and come back in long work", () => {
    const eyes = createEyes();
    let times = 0;
    let there = false;
    for (let t = 0; t < 30_000; t += PICTURE) {
      const now = eyes.step(PICTURE, working(CUES.writing));
      if (now) assert.deepEqual([now.left, now.right], ["GEN", "RPT"]);
      if (now && !there) times++;
      there = !!now;
    }
    assert.ok(times >= 3 && times <= 4, `${times} times`);
  });

  it("vanish at once when the work changes, and never belong to the work before", () => {
    const eyes = createEyes();
    eyes.step(PICTURE, working(CUES.maps));
    assert.equal(eyes.step(500, working(CUES.maps))?.left, "MAPS");
    assert.equal(eyes.step(PICTURE, working(CUES.form))?.left, "FORM");
    assert.equal(eyes.step(PICTURE, working(CUES.skipped)), undefined);
    assert.equal(eyes.step(PICTURE, { run: 1, life: "failed" })?.left, "ERR");
    assert.equal(eyes.step(PICTURE, working(CUES.maps, 0, 2))?.left, "MAPS");
  });

  it("say only once that a run is done", () => {
    const eyes = createEyes();
    const done: Scene = { run: 7, life: "done" };
    assert.equal(eyes.step(PICTURE, done)?.right, "100%");
    for (let t = 0; t < 4000; t += PICTURE) eyes.step(PICTURE, done);
    eyes.step(PICTURE, { run: 7, life: "review" });
    assert.equal(eyes.step(PICTURE, done), undefined);
    assert.equal(eyes.step(PICTURE, { run: 8, life: "done" })?.left, "DONE");
  });
});

describe("a robot without work", () => {
  const ready: Scene = { run: 1, life: "ready" };

  it("moves all the time, and says that it is ready", async () => {
    const page = await createPage();
    pass(page, ready, 1000);
    const places: Point[] = [];
    pass(page, ready, 30_000, () => {
      assert.deepEqual(page.seen().map(({ name }) => name), ["idle"]);
      assert.deepEqual(page.words(), ["READY"]);
      places.push(page.places()[0]);
    });
    assert.equal(page.films.idle.playbackRate, 1);
    // The word breathes with the chest.
    const heights = places.map(([, y]) => y);
    assert.ok(Math.max(...heights) - Math.min(...heights) > 4);
    for (const film of ["performance", "observe", "compare"] as const) assert.equal(page.films[film].currentTime, 0, film);
  });

  it("begins at once when it gets work, from a relaxed pose, at whatever moment that is", async () => {
    let longest = 0;
    for (let at = 0; at < 12; at += 0.4) {
      const page = await createPage();
      pass(page, ready, 400 + at * 1000);
      let ms = 0;
      while (page.seen().every(({ name }) => name !== "performance")) {
        pass(page, working(CUES.rounds, 0, 2), PICTURE);
        ms += PICTURE;
        assert.ok(ms < 750, `${ms} ms after ${at} seconds`);
      }
      const [from, to] = [pictureAt(tracks.idle, page.films.idle.currentTime), pictureAt(tracks.performance, 0)];
      assert.ok(apart(from, to) < 20, `${apart(from, to)} pixels after ${at} seconds`);
      longest = Math.max(longest, ms);
      pass(page, working(CUES.rounds, 0.1, 2), 6000);
      assert.equal(top(page), "observe");
      for (const film of FILMS) for (const { seen } of page.films[film].jumps) assert.equal(seen, 0, film);
    }
    assert.ok(longest > 300, "it ends its movement first");
  });

  it("waits again when the work is done, when it failed, and while the reader looks back", async () => {
    const page = await createPage();
    pass(page, ready, 3000);
    pass(page, working(CUES.rounds, 0.5, 2), 7000);
    pass(page, { run: 2, life: "done" }, 12_000);
    assert.equal(top(page), "idle");
    assert.equal(page.words().at(-1), "COMPLETE");
    const at = page.films.idle.currentTime;
    pass(page, { run: 2, life: "review" }, 2000, () => assert.equal(top(page), "idle"));
    assert.ok(Math.abs(page.films.idle.currentTime - at - 2) < 0.1);
    pass(page, working(CUES.rounds, 0.5, 3), 2000);
    assert.equal(top(page), "performance");
    pass(page, { run: 3, life: "failed" }, 1500);
    assert.equal(top(page), "idle");
    assert.deepEqual(page.words(), ["ERR", "STOP", "FAILED"]);
  });

  it("stands still where nobody sees it, and never moves for a reader who wants no motion", async () => {
    const page = await createPage();
    pass(page, ready, 2000);
    page.scroll(false);
    pass(page, ready, PICTURE);
    const at = page.films.idle.currentTime;
    pass(page, ready, 5000);
    assert.equal(page.films.idle.currentTime, at);
    page.scroll(true);
    pass(page, ready, 1000);
    assert.ok(page.films.idle.currentTime > at + 0.9);
    // Something lies over the page.
    page.robot.halt();
    assert.ok(page.films.idle.paused);

    const calm = await createPage({ calm: true });
    pass(calm, ready, 1000);
    assert.deepEqual(calm.seen().map(({ name }) => name), ["rest"]);
    assert.equal(calm.films.idle.src, "");
  });

  it("stands still in a pause, also when it was just called", async () => {
    const page = await createPage();
    pass(page, ready, 2200);
    pass(page, working(CUES.rounds, 0, 2), 100);
    assert.equal(top(page), "idle");
    const paused: Scene = { run: 2, life: "paused", cue: CUES.rounds };
    pass(page, paused, 400);
    const at = page.films.idle.currentTime;
    pass(page, paused, 5000);
    assert.equal(page.films.idle.currentTime, at);
    pass(page, working(CUES.rounds, 0, 2), 2000);
    assert.equal(top(page), "performance");
  });
});

describe("the hands", () => {
  it("gather, hold as long as the reading takes, compare, and let the result go", async () => {
    const page = await createPage();
    pass(page, working(CUES.rounds), 2700);
    assert.equal(top(page), "performance");
    pass(page, working(CUES.situations), 9000);
    assert.equal(top(page), "observe");
    pass(page, working(CUES.players), 9000);
    assert.equal(top(page), "compare");
    pass(page, working(CUES.simulation), 20_000);
    assert.equal(top(page), "compare");
    pass(page, working(CUES.result), 1700);
    assert.equal(top(page), "performance");
    pass(page, { run: 1, life: "done" }, 5000);
    assert.equal(top(page), "idle");
    // It has played the long film once, from its start to its end, and never jumped where somebody could see it.
    for (const film of FILMS) for (const { seen } of page.films[film].jumps) assert.equal(seen, 0, film);
  });

  it("always have a whole picture at the bottom, and go over between two equal poses", async () => {
    const page = await createPage();
    let before = "";
    const each = () => {
      const seen = page.seen();
      assert.equal(seen[0].alpha, 1);
      assert.ok(seen.length <= 3);
      const now = seen.map(({ name }) => name).join(" ");
      if (now !== before && seen.length === 2 && !now.includes("rest")) {
        const [a, b] = seen.map(({ name }) => pictureAt(tracks[name as "observe"], page.films[name as "observe"].currentTime));
        assert.ok(apart(a, b) < 16, `${now}: ${apart(a, b)}`);
      }
      before = now;
    };
    pass(page, working(CUES.rounds), 5210, each);
    pass(page, working(CUES.maps), 11_130, each);
    pass(page, working(CUES.result), 5000, each);
    assert.equal(top(page), "idle");
  });

  it("take a short way when the result is there early", async () => {
    const page = await createPage();
    pass(page, working(CUES.rounds), 1000);
    let ms = 0;
    while (top(page) !== "idle" && ms < 20_000) {
      pass(page, { run: 1, life: "done" }, PICTURE);
      ms += PICTURE;
    }
    // The whole way of the film would take eleven seconds.
    assert.ok(ms < 6500, `${ms} ms`);
  });

  it("go where the work is when the computer is too slow for the films", async () => {
    const page = await createPage({ power: 0.1 });
    pass(page, working(CUES.rounds), 3200);
    assert.equal(top(page), "observe");
    pass(page, working(CUES.maps), 6500);
    assert.equal(top(page), "compare");
    pass(page, { run: 1, life: "done" }, 6500);
    assert.equal(top(page), "idle");
  });

  it("stay at rest without films, and the words are there all the same", async () => {
    const page = await createPage({ arrives: false });
    pass(page, working(CUES.rounds), 500);
    assert.deepEqual(page.words(), ["SCAN", "RND", "READING ROUNDS"]);
    pass(page, working(CUES.maps), 8000);
    pass(page, { run: 1, life: "done" }, 500);
    assert.equal(top(page), "rest");
    assert.deepEqual(page.words(), ["DONE", "100%", "COMPLETE"]);
  });

  it("stand still in a pause, and go on from the same picture", async () => {
    const page = await createPage();
    pass(page, working(CUES.rounds, 0.2), 1500);
    const paused: Scene = { run: 1, life: "paused", cue: CUES.rounds };
    pass(page, paused, 300);
    const { performance } = page.films;
    const [at, picture] = [performance.currentTime, JSON.stringify(page.seen())];
    assert.deepEqual(page.words(), ["HOLD", "II", "PAUSED"]);
    pass(page, paused, 60_000, () => {
      assert.equal(performance.currentTime, at);
      assert.equal(JSON.stringify(page.seen()), picture);
    });
    pass(page, working(CUES.rounds, 0.2), 200);
    assert.ok(performance.currentTime > at && performance.currentTime < at + 0.3);
    assert.equal(page.words().at(-1), "READING ROUNDS");
  });

  it("wait with a pause until a blink is over, because closed lids hide the words", async () => {
    const page = await createPage();
    // The first blink of the long film.
    while (page.films.performance.currentTime < 17 / 60) pass(page, working(CUES.rounds), PICTURE);
    pass(page, { run: 1, life: "paused", cue: CUES.rounds }, 1000);
    assert.ok(pictureAt(tracks.performance, page.films.performance.currentTime).open > 0.98);
    assert.equal(page.words()[0], "HOLD");
  });

  it("begin at the start with the next run, also in the middle of the last one", async () => {
    const page = await createPage();
    for (const [run, ms] of [[1, 7000], [2, 900], [3, 1500], [4, 12_000]] as const) {
      pass(page, working(CUES.maps, 0.3, run), ms);
      const { performance } = page.films;
      if (ms < 6000) assert.ok(performance.currentTime < ms / 1000, `run ${run}`);
    }
    assert.equal(top(page), "compare");
    for (const { seen } of page.films.performance.jumps) assert.equal(seen, 0);
  });

  it("are where the work is when a closed screen opens again, and use nothing while it is closed", async () => {
    const page = await createPage();
    pass(page, working(CUES.rounds), 1500);
    page.close();
    for (const film of FILMS) assert.equal(page.films[film].src, "");
    page.robot.show(PICTURE, working(CUES.form));
    await page.open();
    pass(page, working(CUES.form), 600);
    assert.equal(top(page), "compare");
    page.close();
    await page.open();
    pass(page, { run: 1, life: "done" }, 600);
    assert.equal(top(page), "idle");
  });

  it("do not do the work a second time when the reader looks at a finished stage", async () => {
    const page = await createPage();
    pass(page, working(CUES.rounds), 4000);
    pass(page, { run: 1, life: "done" }, 9000);
    pass(page, { run: 1, life: "review", cue: CUES.rounds }, 5000, () => assert.deepEqual(page.seen().map(({ name }) => name), ["idle"]));
    assert.equal(page.words().at(-1), "REVIEW");
  });

  it("do not move at all for a reader who wants no motion", async () => {
    const page = await createPage({ calm: true });
    pass(page, working(CUES.players, 0.4), 500);
    assert.deepEqual(page.seen().map(({ name }) => name), ["hold"]);
    assert.deepEqual(page.words(), ["PLAY", "COMP", "PLAYERS"]);
    pass(page, { run: 1, life: "done" }, 500);
    assert.deepEqual(page.seen().map(({ name }) => name), ["rest"]);
    assert.equal(page.words().at(-1), "COMPLETE");
    for (const film of FILMS) assert.equal(page.films[film].src, "");
  });
});

describe("the displays", () => {
  it("show nothing in closed eyes, and nothing on the chest while the comparison is in front of it", async () => {
    const page = await createPage();
    let blinks = 0;
    pass(page, working(CUES.rounds), 1300, () => {
      if (pictureAt(tracks.performance, page.films.performance.currentTime).open > 0.05) return;
      blinks++;
      assert.deepEqual(page.words(), ["READING ROUNDS"]);
    });
    assert.ok(blinks > 0);
    pass(page, working(CUES.maps), 9000);
    let read = 0;
    pass(page, working(CUES.form), 1200, () => {
      assert.ok(!page.words().includes("RECENT FORM"));
      if (page.words().join(" ") === "FORM READ") read += PICTURE;
    });
    assert.ok(read > 900, `${read} ms`);
  });

  it("have the words exactly where the film has the eyes and the chest", async () => {
    const page = await createPage();
    const middle = (quad: Quad) => [0, 1].map((i) => quad.reduce((sum, corner) => sum + corner[i], 0) / 4);
    let looks = 0;
    pass(page, working(CUES.rounds), 1500, () => {
      const [{ name }, ...others] = page.seen();
      if (others.length || name === "rest" || page.words().length < 3) return;
      const { eyes, chest } = pictureAt(tracks.performance, Math.floor(page.films.performance.currentTime * 60 + 1e-6) / 60);
      [...eyes, chest].map(middle).forEach(([x, y], i) => assert.ok(Math.hypot(page.places()[i][0] - x, page.places()[i][1] - y) < 0.01, page.words()[i]));
      looks++;
    });
    assert.ok(looks > 30, `${looks} pictures`);
  });

  it("never show a word at two places, and never let it jump while one film goes over into another one", async () => {
    const page = await createPage();
    let [before, films]: [Map<string, Point>, number] = [new Map(), 0];
    const each = () => {
      const now = new Map(page.words().map((word, i) => [word, page.places()[i]]));
      assert.equal(now.size, page.words().length, page.words().join(" "));
      for (const [word, [x, y]] of now) {
        const last = before.get(word);
        // The head itself does not turn faster than this.
        assert.ok(!last || Math.hypot(x - last[0], y - last[1]) < 6, word);
      }
      before = now;
      if (page.seen().length > 1) films++;
    };
    pass(page, { run: 0, life: "ready" }, 5100, each);
    pass(page, working(CUES.rounds), 7000, each);
    pass(page, working(CUES.maps), 13_000, each);
    pass(page, working(CUES.result), 5000, each);
    assert.equal(top(page), "idle");
    assert.ok(films > 30, `${films} pictures`);
  });

  it("change the place of the words quickly when the next run begins in the middle of the last one", async () => {
    const page = await createPage();
    pass(page, working(CUES.rounds), 1500);
    let [empty, jump]: [number, number] = [0, 0];
    let last: Point | undefined;
    pass(page, working(CUES.rounds, undefined, 2), 500, () => {
      const at = page.words().flatMap((word, i) => (word === "SCAN" ? [page.places()[i]] : []));
      assert.ok(at.length <= 1);
      if (!at.length) empty += PICTURE;
      else if (last) jump = Math.max(jump, Math.hypot(at[0][0] - last[0], at[0][1] - last[1]));
      last = at[0] ?? last;
    });
    // The head was turned. The word does not fly over the face: it goes out there, and comes in here.
    assert.ok(jump > 40 && empty < 60, `${jump} pixels, ${empty} ms without the word`);
  });

  it("have larger letters on the chest and none in the eyes on a phone", async () => {
    const page = await createPage({ wide: 640 });
    pass(page, working(CUES.rounds, 0.1), 500);
    assert.deepEqual(page.words(), ["ROUNDS"]);
  });
});
