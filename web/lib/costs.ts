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

/** Smallest 1, 2, 3 or 5 times a power of ten that covers the value. */
export function niceMaximum(value: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(1, value)));
  return [1, 2, 3, 5, 10].map((step) => step * power).find((candidate) => candidate >= value)!;
}
