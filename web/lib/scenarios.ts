import concurrentInsert from "../../scenarios/concurrent-insert.json";
import concurrentMove from "../../scenarios/concurrent-move.json";
import moveDelete from "../../scenarios/move-delete.json";
import reordered from "../../scenarios/reordered-duplicate-delivery.json";
import type { StepOutcome } from "./crdt";

type Scenario = { name: string; steps: Record<string, unknown>[] };

/** The committed corpus that the Rust tests also replay. */
export const scenarios: { id: string; label: string; question: string; scenario: Scenario }[] = [
  {
    id: "concurrent-insert",
    label: "Two inserts at one spot",
    question: "Alice adds B and Bob adds X between A and C. Whose item comes first?",
    scenario: concurrentInsert,
  },
  {
    id: "concurrent-move",
    label: "Two moves of one item",
    question: "Alice moves C to the front while Bob moves it to the end. Where does it land?",
    scenario: concurrentMove,
  },
  {
    id: "move-delete",
    label: "Move against delete",
    question: "Alice moves B while Bob deletes it. Does B survive?",
    scenario: moveDelete,
  },
  {
    id: "reordered-duplicate-delivery",
    label: "Late and repeated messages",
    question: "Messages arrive out of order and twice. Does the list still settle?",
    scenario: reordered,
  },
];

/** One sentence per replay step, taken from the Rust report. */
export function describeStep(outcome: StepOutcome): string {
  switch (outcome.type) {
    case "local_operation":
      return `Local edit: ${outcome.operation_id}`;
    case "link_changed":
      return `${outcome.left} and ${outcome.right} ${outcome.connected ? "reconnect" : "lose contact"}`;
    case "delivered":
      return `${outcome.operation_id} reaches ${outcome.to}${outcome.outcome === "Duplicate" ? " again, no effect" : ""}`;
    case "assertion_passed":
      return "Check passed";
    case "failed":
      return `Stopped: ${outcome.message}`;
  }
}

/** Compares the visible order only. Convergence itself is asserted in Rust. */
export function sameVisibleOrder(orders: string[][]): boolean {
  return orders.every((order) => order.join("\0") === orders[0]?.join("\0"));
}

/** Turns `?step=`, counted from 1, into an index. Anything invalid means the last step. */
export function readStep(value: string | null | undefined, last: number): number {
  const step = /^\d+$/.test(value ?? "") ? Number(value) - 1 : last;
  return step >= 0 && step <= last ? step : last;
}
