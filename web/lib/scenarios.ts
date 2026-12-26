import concurrentInsert from "../../scenarios/concurrent-insert.json";
import concurrentMove from "../../scenarios/concurrent-move.json";
import moveDelete from "../../scenarios/move-delete.json";
import reordered from "../../scenarios/reordered-duplicate-delivery.json";

type LocalAction = { type: string; item: string; value?: string; index?: number };
type LocalEdit = { type: "local"; id: string; replica: string; action: LocalAction };
type Step =
  | LocalEdit
  | { type: "deliver"; operation: string; to: string }
  | { type: "link"; left: string; right: string; connected: boolean }
  | { type: "assert"; assertion: { type: string; replica?: string; items?: string[] } };
type Scenario = { name: string; steps: Step[] };

/** The committed corpus that the Rust tests also replay. */
export const scenarios: {
  id: string;
  label: string;
  question: string;
  answer: string;
  scenario: Scenario;
}[] = [
  {
    id: "concurrent-insert",
    label: "Two inserts at one spot",
    question: "Alice adds B and Bob adds X between A and C. Whose item comes first?",
    answer:
      "Within each algorithm Alice and Bob agree. The two algorithms choose different orders.",
    scenario: concurrentInsert as Scenario,
  },
  {
    id: "concurrent-move",
    label: "Two moves of one item",
    question: "Alice moves C to the front while Bob moves it to the end. Where does it land?",
    answer: "One move wins for both people, and C appears only once. RGA cannot move items at all.",
    scenario: concurrentMove as Scenario,
  },
  {
    id: "move-delete",
    label: "Move against delete",
    question: "Alice moves B while Bob deletes it. Does B survive?",
    answer: "Here the delete wins, so Alice's move is lost. RGA cannot move items at all.",
    scenario: moveDelete as Scenario,
  },
  {
    id: "reordered-duplicate-delivery",
    label: "Late and repeated messages",
    question: "Messages arrive out of order and twice. Does the list still settle?",
    answer: "Yes. The order of the messages does not matter, and a repeated one changes nothing.",
    scenario: reordered as Scenario,
  },
];

const title = (name: string) => name.slice(0, 1).toUpperCase() + name.slice(1);

/** One sentence per scenario step. */
export function describeSteps({ steps }: Scenario): string[] {
  const edits = new Map(steps.flatMap((step) => (step.type === "local" ? [[step.id, step]] : [])));
  const values = new Map(
    [...edits.values()].flatMap(({ action }) =>
      action.value ? [[action.item, action.value]] : [],
    ),
  );
  const value = (item: string) => values.get(item) ?? item;
  const received = new Set<string>();

  return steps.map((step) => {
    switch (step.type) {
      case "local": {
        const { action } = step;
        const verb = { insert: "adds", move: "moves", delete: "deletes" }[action.type];
        return `${title(step.replica)} ${verb ?? action.type} ${value(action.item)}`;
      }
      case "deliver": {
        const { replica, action } = edits.get(step.operation)!;
        const what = { insert: "new item", move: "move of", delete: "delete of" }[action.type];
        const key = `${step.operation} ${step.to}`;
        const again = received.has(key) ? " again" : "";
        received.add(key);
        return `${title(step.to)} receives ${title(replica)}'s ${what ?? action.type} ${value(action.item)}${again}`;
      }
      case "link":
        return `${title(step.left)} and ${title(step.right)} ${step.connected ? "reconnect" : "lose contact"}`;
      case "assert":
        return step.assertion.type === "visible_order"
          ? `Check: ${title(step.assertion.replica ?? "")} sees ${(step.assertion.items ?? []).map(value).join(", ")}`
          : "Check: both hold the same state";
    }
  });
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
