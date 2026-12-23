"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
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
import { Suspense, useState } from "react";

import {
  type Measure,
  type Workload,
  algorithms,
  measures,
  niceMaximum,
  workloadLabels,
  workloads,
} from "../lib/costs";
import { useQuery } from "../lib/query";

const source = "https://github.com/moritzbrantner/crdt-lab/blob/main/examples/performance.rs";
const number = new Intl.NumberFormat("en");

export function Costs() {
  return (
    <Suspense fallback={<CostView show={() => {}} />}>
      <LinkedCosts />
    </Suspense>
  );
}

function LinkedCosts() {
  const [query, setQuery] = useQuery();
  return (
    <CostView id={query.get("workload")} show={(workload) => setQuery({ workload }, "push")} />
  );
}

function CostView({ id, show }: { id?: string | null; show(id: string | undefined): void }) {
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
              <CostChart workload={workload} measure={measure.id} label={measure.label} />
            </SurfaceContent>
          </Surface>
        ))}
      </SectionGrid>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Algorithm</TableHead>
              <TableHead className="text-right">Edits</TableHead>
              <TableHead className="text-right">Items left</TableHead>
              <TableHead className="text-right">Ordering data</TableHead>
              <TableHead className="text-right">Bytes sent</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {workload.results.map((row) => (
              <TableRow key={`${row.algorithm}-${row.edits}`} className="tabular-nums">
                <TableCell>{algorithms.find(({ id }) => id === row.algorithm)?.label}</TableCell>
                {[row.edits, row.visible_items, row.order_entries, row.operation_bytes].map(
                  (value, index) => (
                    <TableCell key={index} className="text-right">
                      {number.format(value)}
                    </TableCell>
                  ),
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-sm text-muted-foreground">
        These are exact counts, not timings, and every change to the code must reproduce them.{" "}
        <a className="underline" href={source}>
          Read the workload
        </a>
      </p>
    </PageContent>
  );
}

const plot = { width: 560, height: 260, left: 84, right: 92, top: 12, bottom: 34 };

function CostChart(props: { workload: Workload; measure: Measure; label: string }) {
  const { workload, measure, label } = props;
  const sizes = [...new Set(workload.results.map((row) => row.edits))];
  const [active, setActive] = useState<number>();
  const maximum = niceMaximum(Math.max(...workload.results.map((row) => row[measure])));
  const x = (edits: number) =>
    plot.left + (edits / sizes.at(-1)!) * (plot.width - plot.left - plot.right);
  const y = (value: number) =>
    plot.height - plot.bottom - (value / maximum) * (plot.height - plot.top - plot.bottom);
  const series = algorithms.map((algorithm, index) => ({
    ...algorithm,
    color: `var(--series-${index + 1})`,
    rows: workload.results.filter((row) => row.algorithm === algorithm.id),
  }));
  const nearest = (clientX: number, box: DOMRect) => {
    const position = ((clientX - box.left) / box.width) * plot.width;
    return sizes.reduce((best, size) =>
      Math.abs(x(size) - position) < Math.abs(x(best) - position) ? size : best,
    );
  };

  return (
    <figure className="grid gap-2">
      <ul className="flex flex-wrap gap-4 text-sm" aria-hidden="true">
        {series.map(({ id, label: name, color }) => (
          <li key={id} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ background: color }} />
            {name}
          </li>
        ))}
      </ul>
      <svg
        role="img"
        aria-label={`${label} by number of edits. The table below has every value.`}
        viewBox={`0 0 ${plot.width} ${plot.height}`}
        className="w-full"
        onPointerMove={(event) =>
          setActive(nearest(event.clientX, event.currentTarget.getBoundingClientRect()))
        }
        onPointerLeave={() => setActive(undefined)}
      >
        {[0, 0.5, 1].map((share) => (
          <g key={share}>
            <line
              x1={plot.left}
              x2={plot.width - plot.right}
              y1={y(share * maximum)}
              y2={y(share * maximum)}
              className="stroke-border"
            />
            <text
              x={plot.left - 8}
              y={y(share * maximum) + 4}
              textAnchor="end"
              className="fill-muted-foreground text-xs max-sm:text-xl"
            >
              {number.format(share * maximum)}
            </text>
          </g>
        ))}
        {[256, 512, 1024].map((size) => (
          <text
            key={size}
            x={x(size)}
            y={plot.height - 14}
            textAnchor="middle"
            className="fill-muted-foreground text-xs max-sm:text-xl"
          >
            {number.format(size)}
          </text>
        ))}
        {active === undefined ? null : (
          <line
            x1={x(active)}
            x2={x(active)}
            y1={plot.top}
            y2={plot.height - plot.bottom}
            className="stroke-muted-foreground"
          />
        )}
        {series.map(({ id, color, rows }) => (
          <g key={id}>
            <polyline
              points={rows.map((row) => `${x(row.edits)},${y(row[measure])}`).join(" ")}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {rows.map((row) => (
              <circle
                key={row.edits}
                cx={x(row.edits)}
                cy={y(row[measure])}
                r={4}
                fill={color}
                className="stroke-card"
                strokeWidth={2}
              />
            ))}
            <text
              x={x(sizes.at(-1)!) + 10}
              y={y(rows.at(-1)![measure]) + 4}
              className="fill-foreground text-xs max-sm:text-xl"
            >
              {number.format(rows.at(-1)![measure])}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="min-h-5 text-sm text-muted-foreground tabular-nums">
        {active === undefined
          ? "Number of edits"
          : `${number.format(active)} edits: ${series
              .map(
                ({ label: name, rows }) =>
                  `${name} ${number.format(rows.find((row) => row.edits === active)![measure])}`,
              )
              .join(", ")}`}
      </figcaption>
    </figure>
  );
}
