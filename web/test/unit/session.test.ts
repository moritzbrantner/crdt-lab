import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { type Action, play, sentence, waiting } from "../../lib/session";
import { initSync } from "../../wasm/crdt_lab_wasm.js";

initSync({ module: readFileSync(new URL("../../wasm/crdt_lab_wasm_bg.wasm", import.meta.url)) });

const move = (side: "left" | "right", item: string, index: number): Action => ({
  type: "move",
  side,
  item,
  index,
});
const remove = (side: "left" | "right", item: string): Action => ({ type: "delete", side, item });
const deliver = (from: "left" | "right"): Action => ({ type: "deliver", from });
const outcome = (...actions: Action[]) => play(actions).at(-1)!.outcome;

test("waiting changes read as sentences", () => {
  const frame = play([
    move("left", "charlie", 1),
    move("left", "alpha", 2),
    remove("left", "delta"),
  ]).at(-1)!;
  expect(waiting(frame.view, frame.changes, "left").map(sentence)).toEqual([
    "A moved Charlie above Bravo",
    "A moved Alpha below Bravo",
    "A deleted Delta",
  ]);
});

test("the explanation names the move that both lists show", () => {
  const actions = [move("left", "charlie", 0), move("right", "charlie", 3)];
  const won = [
    "Charlie: B's move to the bottom wins over A's move to the top. Both are change number 5, and the later letter wins a tie.",
  ];
  expect(outcome(...actions, deliver("left"))).toEqual(won);
  const frames = play([...actions, deliver("left"), deliver("right")]);
  expect(frames.at(-1)!.outcome).toEqual(won);
  expect(frames.at(-1)!.view.left.items.at(-1)!.value).toBe("Charlie");
});

test("a higher number wins, also against a delete", () => {
  expect(
    outcome(
      remove("right", "bravo"),
      move("left", "alpha", 3),
      move("left", "bravo", 0),
      deliver("left"),
      deliver("left"),
      deliver("right"),
    ),
  ).toEqual([
    "Bravo: A's move to the top wins over B's delete. The higher change number wins: 6 against 5.",
  ]);
});

test("a change made after receiving the other one is not a conflict", () => {
  expect(
    outcome(
      move("left", "charlie", 0),
      deliver("left"),
      move("right", "charlie", 3),
      deliver("right"),
    ),
  ).toEqual(["No item was changed on both sides at once, so every change counts."]);
});

test("two deletes of one item leave nothing to settle", () => {
  expect(
    outcome(remove("left", "delta"), remove("right", "delta"), deliver("left"), deliver("right")),
  ).toEqual(["Both sides did the same to Delta."]);
});
