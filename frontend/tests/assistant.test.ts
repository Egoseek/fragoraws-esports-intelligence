import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { ApiError } from "@/lib/api";
import { startRun, type LiveRun, type RunBody, type RunEvent } from "@/lib/assistant";

const ASK: RunBody = { kind: "team", mode: "claude", team_id: "1", scope: { circuit: "all", include_invalid: false } };
const RUN = 'event: run\ndata: {"id":"run-1"}\n\n';
const STATUS = 'event: status\ndata: {"message":"Starting"}\n\n';
const DONE = "event: done\ndata: {}\n\n";
const STOP = "http://api.test/api/v1/assistant/runs/run-1/stop";
const CODE = "Код 1%";

/** Lets everything happen that needs no time. */
async function settle() {
  for (let i = 0; i < 20; i++) await new Promise(setImmediate);
}

/** An API that sends what the test tells it to, and remembers what the website asks. */
function createApi() {
  const asked: { url: string; init: RequestInit }[] = [];
  let answer: ReadableStreamDefaultController<Uint8Array>;
  let closed = false;
  const api = {
    asked,
    /** Orders arrive at once, never, or only when the test says so. */
    orders: "arrive" as "arrive" | "get lost" | Promise<void>,
    /** What the API was told about the run, for example "stop" or "pause true". */
    told: () => asked.slice(1).map(({ url, init }) => url.split("/").at(-1) + (init.body ? ` ${JSON.parse(String(init.body)).paused}` : "")),
    say: async (...pieces: string[]) => {
      await settle();
      for (const piece of pieces) {
        answer.enqueue(new TextEncoder().encode(piece));
        await settle();
      }
    },
    breaks: () => answer.error(new TypeError("network error")),
    ends: () => answer.close(),
    isClosed: () => closed,
  };
  globalThis.fetch = async (url, init = {}) => {
    asked.push({ url: String(url), init });
    if (asked.length > 1) {
      const { orders } = api;
      if (orders === "get lost") throw new TypeError("network error");
      if (orders !== "arrive") await orders;
      return new Response(null, { status: 204 });
    }
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (answer = c) });
    init.signal!.addEventListener("abort", () => {
      closed = true;
      answer.error(init.signal!.reason);
    });
    return new Response(body);
  };
  return api;
}

describe("a run of the assistant", () => {
  let api: ReturnType<typeof createApi>;
  let run: LiveRun;
  let seen: RunEvent[];
  let untold: boolean[];
  /** How the run ended: the name of the error, or "over". */
  let end: Promise<string>;
  const begin = (body = ASK, code?: string) => {
    api = createApi();
    run = startRun(body, { code, onEvent: (e) => seen.push(e), onUntold: (paused) => untold.push(paused) });
    end = run.over.then(
      () => "over",
      (e: Error) => e.name,
    );
  };
  const later = async (seconds: number) => {
    mock.timers.tick(seconds * 1000);
    await settle();
  };
  beforeEach(() => {
    seen = [];
    untold = [];
    mock.timers.enable({ apis: ["setTimeout"] });
  });
  afterEach(() => mock.timers.reset());

  it("passes on every event, also when a line end arrives in two pieces", async () => {
    begin();
    await api.say('event: run\r\ndata: {"id":"run-1"}\r', '\n\r', '\n: keep-alive\r\n\r\nevent: status\r\ndata: {"mess', 'age":"Starting"}\r\n\r\n', DONE);
    api.ends();
    assert.equal(await end, "over");
    assert.deepEqual(seen, [
      { type: "run", data: { id: "run-1" } },
      { type: "status", data: { message: "Starting" } },
      { type: "done", data: {} },
    ]);
    assert.deepEqual(api.told(), []);
  });

  it("tells the AI to stop, and does not wait for it", async () => {
    begin();
    await api.say(RUN, STATUS);
    run.stop();
    assert.equal(api.asked.at(-1)!.url, STOP, "at once: the page may be closing");
    assert.ok(api.asked.at(-1)!.init.keepalive, "it also arrives when the page is closed");
    assert.equal(await end, "AbortError");
    run.stop();
    await later(60);
    assert.ok(api.isClosed());
    assert.deepEqual(api.told(), ["stop"]);
  });

  it("tells it again when the network fails, because the AI would go on", async () => {
    begin();
    await api.say(RUN);
    api.orders = "get lost";
    run.stop();
    await settle();
    await later(2);
    assert.deepEqual(api.told(), ["stop", "stop"]);
    api.orders = "arrive";
    await later(5);
    await later(60);
    assert.deepEqual(api.told(), ["stop", "stop", "stop"]);
  });

  it("is stopped as soon as it has a name, when the reader is faster than that", async () => {
    begin(ASK, CODE);
    await settle();
    run.stop();
    assert.equal(await end, "AbortError");
    assert.ok(!api.isClosed());
    await api.say(RUN + STATUS);
    assert.ok(api.isClosed());
    assert.deepEqual([api.told(), seen], [["stop"], []]);
  });

  it("is stopped when its connection breaks, because nobody can read the report any more", async () => {
    begin();
    await api.say(RUN);
    api.breaks();
    assert.equal(await end, "TypeError");
    assert.deepEqual(api.told(), ["stop"]);
  });

  it("is stopped when its events end without the last one, because something on the way has cut them off", async () => {
    begin(ASK, CODE);
    await api.say(RUN, STATUS);
    api.ends();
    assert.equal(await end, "Error");
    await later(60);
    assert.deepEqual(api.told(), ["pause false", "stop"]);
  });

  it("is left alone when it is over", async () => {
    begin(ASK, CODE);
    await api.say(RUN, STATUS, DONE);
    api.ends();
    assert.equal(await end, "over");
    run.stop();
    run.pause(true);
    await later(60);
    assert.deepEqual(api.told(), ["pause false"]);
  });

  it("by the rules only loses its connection: it costs nothing", async () => {
    begin({ ...ASK, mode: "template" });
    await api.say(RUN);
    run.pause(true);
    run.stop();
    assert.equal(await end, "AbortError");
    assert.ok(api.isClosed());
    assert.deepEqual(api.told(), []);
  });

  it("says in the public demo that its page is open: at once, every ten seconds, and never after a stop", async () => {
    begin(ASK, CODE);
    await api.say(RUN);
    assert.deepEqual(api.told(), ["pause false"]);
    await later(10);
    run.pause(true);
    await settle();
    await later(10);
    assert.deepEqual(api.told(), ["pause false", "pause false", "pause true", "pause true"]);
    api.orders = "get lost";
    await later(10);
    await later(2);
    assert.equal(api.told().length, 6, "a sign that got lost is given again soon");
    run.stop();
    await settle();
    await later(2);
    assert.deepEqual(api.told().slice(6), ["stop", "stop"]);
  });

  it("can be paused, also before it has a name", async () => {
    begin();
    run.pause(true);
    await api.say(RUN, STATUS);
    run.pause(false);
    await settle();
    await later(60);
    assert.deepEqual(api.told(), ["pause true", "pause false"]);
    assert.deepEqual(untold, []);
  });

  it("is told one thing after the other, so that a slow pause never arrives after its end", async () => {
    begin();
    await api.say(RUN);
    let arrives!: () => void;
    api.orders = new Promise((resolve) => (arrives = resolve));
    run.pause(true);
    run.pause(false);
    run.pause(true);
    run.pause(false);
    await settle();
    assert.deepEqual(api.told(), ["pause true"]);
    api.orders = "arrive";
    arrives();
    await settle();
    assert.deepEqual(api.told(), ["pause true", "pause false"]);
  });

  it("does not look paused when the pause cannot be told, and takes the next one", async () => {
    begin();
    await api.say(RUN);
    api.orders = "get lost";
    run.pause(true);
    await settle();
    await later(2);
    assert.deepEqual(untold, []);
    await later(2);
    await later(60);
    assert.deepEqual([api.told(), untold], [["pause true", "pause true", "pause true"], [false]]);
    api.orders = "arrive";
    run.pause(true);
    await settle();
    assert.deepEqual([api.told().length, untold], [4, [false]]);
  });

  it("carries the access code of the public demo, in any alphabet", async () => {
    begin();
    assert.equal(new Headers(api.asked[0].init.headers).get("Access-Code"), null);
    begin(ASK, CODE);
    assert.equal(decodeURIComponent(new Headers(api.asked[0].init.headers).get("Access-Code")!), CODE);
  });

  it("says in words why the API refuses it", async () => {
    const why = async (answer: Response) => {
      globalThis.fetch = async () => answer;
      return startRun(ASK, { onEvent: () => {}, onUntold: () => {} }).over.then(
        () => assert.fail("it must be refused"),
        (e: ApiError) => [e.status, e.message],
      );
    };
    assert.deepEqual(await why(Response.json({ error: "invalid_request", detail: [{ msg: "Value error, pick two different teams" }] }, { status: 422 })), [422, "pick two different teams"]);
    assert.deepEqual(await why(new Response("<h1>Gateway Timeout</h1>", { status: 504 })), [504, "The server answered with an error (504). Try again in a moment."]);
  });
});
