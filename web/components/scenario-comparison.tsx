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
import { Suspense, useMemo } from "react";

import { type Replay, compareAlgorithms } from "../lib/crdt";
import { type Query, useQuery } from "../lib/query";
import { describeSteps, readStep, sameVisibleOrder, scenarios } from "../lib/scenarios";
import { ModuleNotice, useCrdtModule } from "./crdt-module";
import { StepButtons, StepList } from "./steps";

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
  const { scenario } = selected;
  const last = scenario.steps.length - 1;
  const step = readStep(requested, last);
  const steps = useMemo(() => describeSteps(scenario), [scenario]);
  const [module, retry] = useCrdtModule();
  const comparison = useMemo(
    () => (module === "ready" ? compareAlgorithms(scenario) : undefined),
    [module, scenario],
  );

  const scenarioParam = selected === scenarios[0] ? undefined : selected.id;
  const goTo = (next: number) =>
    show(
      { scenario: scenarioParam, step: next === last ? undefined : String(next + 1) },
      "replace",
    );
  return (
    <PageContent>
      <PageHeader>
        <div className="max-w-3xl">
          <PageTitle>One conflict, two algorithms</PageTitle>
          <PageDescription>
            Alice and Bob each edit their own copy of a list. Two algorithms merge the same edits,
            received in the same order. Agreeing on a result does not mean agreeing on the best one.
          </PageDescription>
        </div>
      </PageHeader>
      <ModuleNotice state={module} retry={retry} />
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
      <div className="grid max-w-3xl gap-1">
        <p className="font-medium">{selected.question}</p>
        <p className="text-muted-foreground">{selected.answer}</p>
      </div>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="min-w-0 flex-1 basis-64">
            <span className="text-sm text-muted-foreground">
              Step {step + 1} of {last + 1}
            </span>
            <br />
            <span className="font-medium">{steps[step]}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <StepButtons step={step} last={last} onStep={goTo} />
            <Button
              variant="outline"
              className="aria-disabled:opacity-50"
              aria-disabled={step === 0}
              onClick={() => step > 0 && goTo(0)}
            >
              Start over
            </Button>
          </div>
        </div>
        <Slider
          thumbAriaLabel="Step"
          min={0}
          max={last}
          step={1}
          value={[step]}
          onValueChange={([value = last]) => goTo(value)}
        />
      </div>
      <SectionGrid columns="two">
        <Algorithm
          name="Movable list"
          summary="Every item stores a position. When both change the same item, the edit with the higher number wins."
          replay={comparison?.baseline}
          step={step}
        />
        <Algorithm
          name="RGA"
          summary="Every item stores which item it follows. Items can be added and deleted, but not moved."
          stops="RGA has no way to move an item."
          replay={comparison?.rga}
          step={step}
        />
      </SectionGrid>
      <Surface aria-label="All steps" className="grid content-start gap-4">
        <SurfaceHeader>
          <SurfaceTitle>All steps</SurfaceTitle>
        </SurfaceHeader>
        <SurfaceContent>
          <StepList label="Steps" steps={steps} step={step} onStep={goTo} />
        </SurfaceContent>
      </Surface>
    </PageContent>
  );
}

function Algorithm(props: {
  name: string;
  summary: string;
  /** Why this algorithm can stop at a committed scenario. */
  stops?: string;
  replay?: Replay;
  step: number;
}) {
  const { name, summary, stops, replay, step } = props;
  const reached = replay ? Math.min(step, replay.steps.length - 1) : 0;
  const current = replay?.steps[reached];
  const orders = current?.snapshots.map(({ snapshot }) => snapshot.items.map(({ id }) => id)) ?? [];
  const failed = current?.outcome.type === "failed" ? current.outcome.message : undefined;
  return (
    <Surface aria-label={name} className="grid content-start gap-4">
      <SurfaceHeader>
        <SurfaceTitle>{name}</SurfaceTitle>
        <SurfaceDescription>{summary}</SurfaceDescription>
      </SurfaceHeader>
      <SurfaceContent className="grid min-h-40 content-start gap-4">
        {current ? (
          <>
            <dl className="grid gap-3">
              {current.snapshots.map(({ replica, snapshot }) => (
                <div key={replica} className="grid grid-cols-[4rem_1fr] items-center gap-3">
                  <dt className="text-sm text-muted-foreground capitalize">{replica}</dt>
                  <dd className="flex min-h-10 flex-wrap items-center gap-2" data-replica={replica}>
                    {snapshot.items.map((item) => (
                      <span
                        key={item.id}
                        className="grid size-10 place-items-center rounded-md border border-border bg-background font-medium"
                      >
                        {item.value}
                      </span>
                    ))}
                    {snapshot.items.length === 0 ? (
                      <em className="text-sm text-muted-foreground not-italic">Empty list</em>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
            {failed ? (
              <p className="text-sm text-destructive">
                Stopped at step {reached + 1}. {stops ?? failed}
              </p>
            ) : (
              <p className="text-sm">
                {sameVisibleOrder(orders)
                  ? "Alice and Bob see the same list."
                  : "Alice and Bob see different lists."}
                {current.outcome.type === "assertion_passed" ? " The check passed." : ""}
              </p>
            )}
          </>
        ) : null}
      </SurfaceContent>
    </Surface>
  );
}
