import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSecondClick } from "@/lib/clicks";
import { whoIsMissing } from "@/lib/teams";

describe("the start of an analysis", () => {
  it("takes a click and the keyboard, but not the second click of a double click on the list above the button", () => {
    assert.deepEqual([0, 1, 2, 3].map((detail) => isSecondClick({ detail })), [false, false, true, true]);
  });

  it("says what is still to choose, until there are two different teams", () => {
    assert.equal(whoIsMissing(undefined, undefined), "Choose our team and the opponent.");
    assert.equal(whoIsMissing("a", undefined), "Choose the opponent.");
    assert.equal(whoIsMissing(null, "b"), "Choose our team.");
    assert.equal(whoIsMissing("a", "a"), "Choose two different teams.");
    assert.equal(whoIsMissing("a", "b"), null);
  });
});
