"use client";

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
import { Button } from "@moritzbrantner/ui/components/stable/button";
import { Slider } from "@moritzbrantner/ui/components/stable/slider";
import { Suspense, useEffect, useState } from "react";

import { type Comparison, type Replay, compareAlgorithms, loadCrdt } from "../lib/crdt";
import { type Query, useQuery } from "../lib/query";
import { describeStep, readStep, sameVisibleOrder, scenarios } from "../lib/scenarios";

type View = { id?: string | null; step?: string | null };
type Show = (query: Query, mode: "push" | "replace") => void;

export function ScenarioComparison() {
  return (
    <Suspense fallback={<ScenarioView show={() => {}} />}>
      <LinkedScenario />
    </Suspense>
  );
}

function LinkedScenario() {
  const [query, setQuery] = useQuery();
  return <ScenarioView id={query.get("scenario")} step={query.get("step")} show={setQuery} />;
}

/** `?scenario=` picks the scenario and `?step=` the step, counted from 1. */
function ScenarioView({ id, step: requested, show }: View & { show: Show }) {
  const selected = scenarios.find((entry) => entry.id === id) ?? scenarios[0]!;
  const last = selected.scenario.steps.length - 1;
  const step = readStep(requested, last);
  const [result, setResult] = useState<{ id: string; comparison: Comparison }>();
  const comparison = result?.id === selected.id ? result.comparison : undefined;
  const [error, setError] = useState<string>();

  useEffect(() => {
    let live = true;
    loadCrdt().then(
      () =>
        live && setResult({ id: selected.id, comparison: compareAlgorithms(selected.scenario) }),
      (cause: unknown) => live && setError(`The Rust module did not load: ${String(cause)}`),
    );
    return () => {
      live = false;
    };
  }, [selected]);

  const scenarioParam = selected === scenarios[0] ? undefined : selected.id;
  return (
    <PageContent>
      <PageHeader>
        <div>
          <PageTitle>One conflict, two algorithms</PageTitle>
          <PageDescription>
            Both algorithms replay the same edits and the same message order. Agreeing on a result
            does not mean agreeing on the best one.
          </PageDescription>
        </div>
      </PageHeader>
      <div role="group" aria-label="Scenario" className="flex flex-wrap gap-2">
        {scenarios.map((entry) => (
          <Button
            key={entry.id}
            variant={entry.id === selected.id ? "default" : "outline"}
            aria-pressed={entry.id === selected.id}
            onClick={() =>
              show({ scenario: entry === scenarios[0] ? undefined : entry.id }, "push")
            }
          >
            {entry.label}
          </Button>
        ))}
      </div>
      <p>{selected.question}</p>
      <div className="grid gap-3">
        <span id="step-label" className="text-sm font-medium">
          Step {step + 1} of {last + 1}
        </span>
        <Slider
          aria-labelledby="step-label"
          min={0}
          max={last}
          step={1}
          value={[step]}
          onValueChange={([value = last]) =>
            show(
              { scenario: scenarioParam, step: value === last ? undefined : String(value + 1) },
              "replace",
            )
          }
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <SectionGrid columns="two">
        <Algorithm
          name="Movable list"
          summary="Each item has a position. The latest move wins."
          replay={comparison?.baseline}
          step={step}
        />
        <Algorithm
          name="RGA"
          summary="Each item follows a predecessor. It has no move operation."
          replay={comparison?.rga}
          step={step}
        />
      </SectionGrid>
    </PageContent>
  );
}

function Algorithm(props: { name: string; summary: string; replay?: Replay; step: number }) {
  const { name, summary, replay, step } = props;
  const reached = replay ? Math.min(step, replay.steps.length - 1) : 0;
  const current = replay?.steps[reached];
  const orders = current?.snapshots.map(({ snapshot }) => snapshot.items.map(({ id }) => id)) ?? [];
  return (
    <Surface aria-label={name} className="grid content-start gap-4">
      <SurfaceHeader>
        <SurfaceTitle>{name}</SurfaceTitle>
        <SurfaceDescription>{summary}</SurfaceDescription>
      </SurfaceHeader>
      <SurfaceContent className="grid min-h-56 content-start gap-4">
        {current ? (
          <>
            <p className={current.outcome.type === "failed" ? "text-destructive" : undefined}>
              {describeStep(current.outcome)}
            </p>
            <dl className="grid gap-3">
              {current.snapshots.map(({ replica, snapshot }) => (
                <div key={replica} className="grid grid-cols-[4rem_1fr] items-center gap-3">
                  <dt className="text-sm text-muted-foreground capitalize">{replica}</dt>
                  <dd className="flex min-h-10 flex-wrap gap-2" data-replica={replica}>
                    {snapshot.items.map((item) => (
                      <span
                        key={item.id}
                        className="grid size-10 place-items-center rounded-md border border-border bg-background font-medium"
                      >
                        {item.value}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-muted-foreground">
              {sameVisibleOrder(orders) ? "Same visible order" : "Different visible order"}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Loading the Rust module</p>
        )}
      </SurfaceContent>
    </Surface>
  );
}
