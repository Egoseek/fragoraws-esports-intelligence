import { QueryClient, QueryObserver } from "@tanstack/react-query";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ApiError } from "@/lib/api";
import { watchForReturn } from "@/lib/comeback";

/** The pages look every few seconds. Here it is every few milliseconds. */
const EVERY = 5;
const away = () => new ApiError(0, "network", "Cannot reach the API");

/** A page with several requests, and a data service that can go away. */
function createPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const service = { error: undefined as Error | undefined, looks: 0, asked: [] as string[] };
  const answer = async <T>(value: T) => {
    if (service.error) throw service.error;
    return value;
  };
  const ends: (() => void)[] = [];
  return {
    client,
    service,
    show(name: string, error?: () => Error | undefined) {
      const load = async () => {
        service.asked.push(name);
        const own = error?.();
        if (own) throw own;
        return answer(name);
      };
      const part = new QueryObserver(client, { queryKey: [name], queryFn: load });
      ends.push(part.subscribe(() => {}));
      return () => part.getCurrentResult();
    },
    watch: () => ends.push(watchForReturn(client, () => (service.looks++, answer("status")), EVERY)),
    leave() {
      ends.forEach((end) => end());
      client.clear();
    },
  };
}

/** Waits until something is true, at most a second. */
async function until(true_: () => boolean, what: string) {
  for (const end = Date.now() + 1000; !true_(); await sleep(1)) assert.ok(Date.now() < end, what);
}

describe("when the data service is away", () => {
  let page: ReturnType<typeof createPage>;
  afterEach(() => page.leave());

  it("loads everything that is missing as soon as it is back, without a click", async () => {
    page = createPage();
    page.service.error = away();
    page.watch();
    const [teams, players] = [page.show("teams"), page.show("players")];
    await until(() => teams().isError && players().isError && page.service.looks > 2, "it looks again and again");
    // Until then, the message stays as it is. Only the small question for the service goes out.
    assert.deepEqual(page.service.asked, ["teams", "players"]);
    page.service.error = undefined;
    await until(() => teams().data === "teams" && players().data === "players", "both parts are there");
  });

  it("looks no more when nothing is missing, and starts again the next time", async () => {
    page = createPage();
    page.watch();
    const teams = page.show("teams");
    await until(() => teams().isSuccess, "the page is there");
    await sleep(EVERY * 6);
    assert.equal(page.service.looks, 0);
    page.service.error = new ApiError(503, "database_unavailable", "No database");
    const players = page.show("players");
    await until(() => players().isError && page.service.looks > 0, "the database is away");
    page.service.error = undefined;
    await until(() => players().isSuccess, "it is back");
    const { looks } = page.service;
    await sleep(EVERY * 6);
    assert.equal(page.service.looks, looks);
    assert.deepEqual(page.service.asked, ["teams", "players", "players"]);
  });

  it("leaves answers alone: what does not exist is not asked for again", async () => {
    page = createPage();
    page.watch();
    const team = page.show("unknown team", () => new ApiError(404, "not_found", "Team not found"));
    await until(() => team().isError, "the answer is there");
    await sleep(EVERY * 6);
    assert.equal(page.service.looks, 0);
    assert.deepEqual(page.service.asked, ["unknown team"]);
  });

  it("ends with the page", async () => {
    page = createPage();
    page.service.error = away();
    const end = watchForReturn(page.client, async () => void page.service.looks++, EVERY);
    const teams = page.show("teams");
    await until(() => teams().isError, "the service is away");
    end();
    await sleep(EVERY * 6);
    assert.equal(page.service.looks, 0);
  });
});
