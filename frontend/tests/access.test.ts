import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { currentAccess, reportsLeft, rememberCode } from "@/lib/access";
import { ApiError } from "@/lib/api";

const kept = new Map<string, string>();
const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value), removeItem: (key: string) => kept.delete(key) };
Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });

const answer = (body: unknown, status = 200) => void (globalThis.fetch = async () => Response.json(body, { status }));
const REFUSED = { error: "http_error", detail: "This access code is not right." };

describe("the access code of the public demo", () => {
  it("is remembered by the browser, and tells how many AI reports are left", async () => {
    assert.deepEqual(currentAccess(), { code: undefined });
    rememberCode("right-code");
    answer({ reports_left: 27 });
    assert.equal(await reportsLeft("right-code"), 27);
    assert.deepEqual([currentAccess().code, [...kept.values()]], ["right-code", ["right-code"]]);
  });

  it("stays when only the demo does not answer, or when a network in between refuses the request", async () => {
    answer({ detail: "The database does not answer.", error: "database_unavailable" }, 503);
    await assert.rejects(reportsLeft("right-code"), (e: ApiError) => e.code === "database_unavailable");
    globalThis.fetch = async () => new Response("<h1>Forbidden</h1>", { status: 403 });
    await assert.rejects(reportsLeft("right-code"), (e: ApiError) => e.status === 403);
    answer({ error: { code: "403", message: "Forbidden" } }, 403);
    await assert.rejects(reportsLeft("right-code"), (e: ApiError) => e.status === 403);
    assert.equal(currentAccess().code, "right-code");
  });

  it("is forgotten when it is wrong, and the page can say why", async () => {
    answer(REFUSED, 403);
    await assert.rejects(reportsLeft("right-code"), ApiError);
    assert.deepEqual([currentAccess(), kept.size], [{ problem: REFUSED.detail }, 0]);
  });

  it("works until the page is closed where the browser may not keep anything", () => {
    Object.defineProperty(globalThis, "localStorage", { get: () => assert.fail("private window"), configurable: true });
    rememberCode("another-code");
    assert.equal(currentAccess().code, "another-code");
  });
});
