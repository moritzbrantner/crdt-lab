import committed from "../../.performance/results.json";

export type Algorithm = "movable-list" | "rga";
export type Measure = "operation_bytes" | "order_entries";
export type Row = {
  algorithm: Algorithm;
  edits: number;
  visible_items: number;
  operation_bytes: number;
  order_entries: number;
};
export type Workload = { id: string; seed: number | null; results: Row[] };

/** The committed results that CI reproduces exactly. */
export const workloads = committed as Workload[];

export const workloadLabels: Record<string, { label: string; description: string }> = {
  append: { label: "Append", description: "One person adds every item at the end." },
  mixed: {
    label: "Insert and delete",
    description: "One person inserts anywhere and deletes about every third time.",
  },
};

export const algorithms: { id: Algorithm; label: string }[] = [
  { id: "movable-list", label: "Movable list" },
  { id: "rga", label: "RGA" },
];

/** The result of the largest run in one sentence. */
export function conclusion({ results }: Workload): string {
  const edits = Math.max(...results.map((row) => row.edits));
  const at = (id: Algorithm) => results.find((row) => row.edits === edits && row.algorithm === id)!;
  const list = at("movable-list");
  const rga = at("rga");
  const compare = (measure: Measure, what: string) => {
    const ratio = list[measure] / rga[measure];
    return ratio >= 1
      ? `${ratio.toFixed(1)} times as ${what === "bytes" ? "many" : "much"} ${what} as RGA`
      : `${Math.round((1 - ratio) * 100)}% ${what === "bytes" ? "fewer" : "less"} ${what} than RGA`;
  };
  return `After ${edits.toLocaleString("en")} edits, the movable list stores ${compare("order_entries", "ordering data")} and sends ${compare("operation_bytes", "bytes")}.`;
}

export const measures: { id: Measure; label: string; description: string }[] = [
  {
    id: "order_entries",
    label: "Ordering data",
    description:
      "What each replica stores to keep the order: position digits for the movable list, items including deleted ones for RGA.",
  },
  {
    id: "operation_bytes",
    label: "Bytes sent",
    description: "Size of all operations as JSON, sent to one other replica.",
  },
];
