import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";

import { compareAlgorithms } from "../../lib/crdt";
import { describeSteps, readStep, sameVisibleOrder, scenarios } from "../../lib/scenarios";
import { initSync } from "../../wasm/crdt_lab_wasm.js";

initSync({ module: readFileSync(new URL("../../wasm/crdt_lab_wasm_bg.wasm", import.meta.url)) });

test("the site shows every committed scenario", () => {
  const files = readdirSync(new URL("../../../scenarios/", import.meta.url));
  expect(scenarios.map(({ id }) => `${id}.json`).toSorted()).toEqual(files.toSorted());
});

test("both algorithms converge on concurrent inserts but choose a different order", () => {
  const { baseline, rga } = compareAlgorithms(scenarios[0]!.scenario);
  const orders = [baseline, rga].map((replay) =>
    replay.final_snapshots.map(({ snapshot }) => snapshot.items.map(({ value }) => value)),
  );
  expect(baseline.passed && rga.passed).toBe(true);
  expect(orders.every((order) => sameVisibleOrder(order))).toBe(true);
  expect(orders[0]![0]).toEqual(["A", "B", "X", "C"]);
  expect(orders[1]![0]).toEqual(["A", "X", "B", "C"]);
});

test("RGA reports an unsupported move instead of imitating it", () => {
  const { rga } = compareAlgorithms(scenarios[1]!.scenario);
  expect(rga.passed).toBe(false);
  const stopped = rga.steps.at(-1)!;
  expect(stopped.outcome.type).toBe("failed");
  expect(describeSteps(scenarios[1]!.scenario)[stopped.index]).toBe("Alice moves C");
});

test("every step reads as a sentence about Alice and Bob", () => {
  expect(describeSteps(scenarios[3]!.scenario)).toEqual([
    "Alice adds A",
    "Alice adds B",
    "Alice adds C",
    "Alice and Bob lose contact",
    "Alice and Bob reconnect",
    "Bob receives Alice's new item C",
    "Bob receives Alice's new item A",
    "Bob receives Alice's new item A again",
    "Bob receives Alice's new item B",
    "Check: both hold the same state",
    "Check: Bob sees A, B, C",
  ]);
});

test("a step from the address is used only when it exists", () => {
  expect(readStep("1", 5)).toBe(0);
  expect(readStep("6", 5)).toBe(5);
  for (const value of [undefined, null, "", "0", "7", "-1", "1.5", "x"]) {
    expect(readStep(value, 5)).toBe(5);
  }
});
