import init, { TwoReplicaListLab, compare_sequence_scenario_json } from "../wasm/crdt_lab_wasm.js";

let ready: Promise<unknown> | undefined;

/** Loads the Rust implementation once. It owns every CRDT rule shown on the site. */
export function loadCrdt() {
  ready ??= init();
  return ready;
}

export type Side = "left" | "right";
export type Item = { id: string; value: string };
export type Operation = {
  timestamp: { replica: string; counter: number };
  kind: Record<string, { item?: string }>;
};
export type ListView = {
  left: { items: Item[] };
  right: { items: Item[] };
  leftOutbox: Operation[];
  rightOutbox: Operation[];
  converged: boolean;
};

export { TwoReplicaListLab };

export function readView(lab: TwoReplicaListLab): ListView {
  return JSON.parse(lab.view_json()) as ListView;
}

export function compareAlgorithms(scenario: unknown): Comparison {
  return JSON.parse(compare_sequence_scenario_json(JSON.stringify(scenario))) as Comparison;
}

export type StepOutcome =
  | { type: "local_operation"; operation_id: string }
  | { type: "link_changed"; left: string; right: string; connected: boolean }
  | { type: "delivered"; operation_id: string; from: string; to: string; outcome: string }
  | { type: "assertion_passed" }
  | { type: "failed"; message: string };

export type Replay = {
  passed: boolean;
  final_snapshots: {
    replica: string;
    snapshot: { items: Item[] };
    invariant_violations?: unknown[];
  }[];
  steps: {
    index: number;
    outcome: StepOutcome;
    snapshots: { replica: string; snapshot: { items: Item[] } }[];
  }[];
  failure: { step_index: number | null; message: string } | null;
};

export type Comparison = { baseline: Replay; rga: Replay };

export function describeOperation(operation: Operation) {
  const [kind = "Operation", detail] = Object.entries(operation.kind)[0] ?? [];
  const { replica, counter } = operation.timestamp;
  return `${kind}${detail?.item ? ` ${detail.item}` : ""} (${replica}:${counter})`;
}
