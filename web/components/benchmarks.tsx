"use client";

import { ChartLines } from "@moritzbrantner/charts/plain";
import { Table, type TableColumnDef } from "@moritzbrantner/tables/table";
import { Button } from "@moritzbrantner/ui/components/stable/button";
import {
  PageContent,
  PageDescription,
  PageHeader,
  PageTitle,
  SectionGrid,
  Surface,
  SurfaceContent,
  SurfaceDescription,
  SurfaceHeader,
  SurfaceTitle,
} from "@moritzbrantner/ui/shell";
import { Suspense } from "react";

import {
  type Measure,
  type Row,
  type Workload,
  algorithms,
  measures,
  workloadLabels,
  workloads,
} from "../lib/benchmarks";
import { useQuery } from "../lib/query";

const source = "https://github.com/moritzbrantner/crdt-lab/blob/main/examples/performance.rs";
const number = new Intl.NumberFormat("en");

const count = (id: string, header: string, accessor: keyof Row): TableColumnDef<Row> => ({
  id,
  header,
  accessor,
  align: "end",
  cell: ({ value }) => number.format(Number(value)),
});

const columns: TableColumnDef<Row>[] = [
  {
    id: "algorithm",
    header: "Algorithm",
    accessor: (row) => algorithms.find(({ id }) => id === row.algorithm)?.label,
    cellClassName: "whitespace-nowrap",
  },
  count("edits", "Edits", "edits"),
  count("items", "Items left", "visible_items"),
  count("order", "Ordering data", "order_entries"),
  count("bytes", "Bytes sent", "operation_bytes"),
];

export function Benchmarks() {
  return (
    <Suspense fallback={<BenchmarkView show={() => {}} />}>
      <LinkedBenchmarks />
    </Suspense>
  );
}

function LinkedBenchmarks() {
  const [query, setQuery] = useQuery();
  return (
    <BenchmarkView id={query.get("workload")} show={(workload) => setQuery({ workload }, "push")} />
  );
}

function BenchmarkView({ id, show }: { id?: string | null; show(id: string | undefined): void }) {
  const workload = workloads.find((entry) => entry.id === id) ?? workloads[0]!;
  return (
    <PageContent>
      <PageHeader>
        <div>
          <PageTitle>What keeping the order costs</PageTitle>
          <PageDescription>
            Both algorithms show the same list in the end. They differ in what they store and send
            to get there.
          </PageDescription>
        </div>
      </PageHeader>
      <div role="group" aria-label="Workload" className="flex flex-wrap gap-2">
        {workloads.map((entry) => (
          <Button
            key={entry.id}
            variant={entry === workload ? "default" : "outline"}
            aria-pressed={entry === workload}
            onClick={() => show(entry === workloads[0] ? undefined : entry.id)}
          >
            {workloadLabels[entry.id]?.label ?? entry.id}
          </Button>
        ))}
      </div>
      <p>{workloadLabels[workload.id]?.description}</p>
      <SectionGrid columns="two">
        {measures.map((measure) => (
          <Surface key={measure.id} aria-label={measure.label} className="grid content-start gap-4">
            <SurfaceHeader>
              <SurfaceTitle>{measure.label}</SurfaceTitle>
              <SurfaceDescription>{measure.description}</SurfaceDescription>
            </SurfaceHeader>
            <SurfaceContent>
              <MeasureChart workload={workload} measure={measure.id} label={measure.label} />
            </SurfaceContent>
          </Surface>
        ))}
      </SectionGrid>
      <Table
        ariaLabel="All counts"
        columns={columns}
        density="compact"
        rowKey={(row) => `${row.algorithm}-${row.edits}`}
        rows={workload.results}
      />
      <p className="text-sm text-muted-foreground">
        These are exact counts, not timings, and every change to the code must reproduce them.{" "}
        <a className="underline" href={source}>
          Read the workload
        </a>
      </p>
    </PageContent>
  );
}

function MeasureChart(props: { workload: Workload; measure: Measure; label: string }) {
  const { workload, measure, label } = props;
  return (
    <ChartLines
      ariaLabel={`${label} by number of edits. The table below has every value.`}
      series={algorithms.map(({ id, label: name }) => ({
        id,
        label: name,
        points: workload.results
          .filter((row) => row.algorithm === id)
          .map((row) => ({ x: row.edits, y: row[measure] })),
      }))}
      xLabel="Edits"
    />
  );
}
