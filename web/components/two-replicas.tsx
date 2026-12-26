"use client";

import {
  PageActions,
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
import {
  ReorderHandle,
  ReorderableItem,
  ReorderableList,
} from "@moritzbrantner/ui/components/data/resource-list";
import { Button } from "@moritzbrantner/ui/components/stable/button";
import { ArrowDownIcon, ArrowUpIcon, Trash2Icon } from "lucide-react";
import { type MouseEvent, useMemo, useState } from "react";
import { flushSync } from "react-dom";

import type { Item, Side } from "../lib/crdt";
import {
  type Action,
  type Change,
  type Frame,
  letter,
  otherSide,
  play,
  sentence,
  waiting,
} from "../lib/session";
import { ModuleNotice, useCrdtModule } from "./crdt-module";
import { StepButtons, StepList } from "./steps";

const conflict: Action[] = [
  { type: "move", side: "left", item: "charlie", index: 0 },
  { type: "move", side: "right", item: "charlie", index: 3 },
];

export function TwoReplicas() {
  const [module, retry] = useCrdtModule();
  const [{ actions, at }, setSession] = useState<{ actions: Action[]; at: number }>({
    actions: [],
    at: 0,
  });
  const frames = useMemo(() => (module === "ready" ? play(actions) : undefined), [module, actions]);
  const frame = frames?.[at];

  /** A new action drops the steps after the current one. */
  const act = (...added: Action[]) =>
    setSession({ actions: [...actions.slice(0, at), ...added], at: at + added.length });
  const start = (first: Action[]) => setSession({ actions: first, at: first.length });

  const outbox = (side: Side) => (frame ? waiting(frame.view, frame.changes, side) : []);
  const outboxes = { left: outbox("left"), right: outbox("right") };
  const deliverAll = (["left", "right"] as const).flatMap((from) =>
    outboxes[from].map((): Action => ({ type: "deliver", from })),
  );

  return (
    <PageContent>
      <PageHeader>
        <div className="max-w-3xl">
          <PageTitle>Reorder one list on two replicas</PageTitle>
          <PageDescription>
            Two people reorder the same list while offline. When their changes meet, both must end
            with the same order, without a server deciding. A list that can do this is called a
            CRDT. Each person's copy of it is a replica.
          </PageDescription>
        </div>
        <PageActions>
          <Button disabled={!frame} onClick={() => start(conflict)}>
            Create a conflict
          </Button>
          <Button
            variant="outline"
            disabled={deliverAll.length === 0}
            onClick={() => act(...deliverAll)}
          >
            Deliver everything
          </Button>
          <Button
            variant="outline"
            disabled={!frame || actions.length === 0}
            onClick={() => start([])}
          >
            Reset
          </Button>
        </PageActions>
      </PageHeader>
      <ModuleNotice state={module} retry={retry} />
      <SectionGrid columns="two">
        {(["left", "right"] as const).map((side) => (
          <Replica
            key={side}
            side={side}
            items={frame?.view[side].items}
            others={frame?.view[otherSide[side]].items ?? []}
            outbox={outboxes[side]}
            onAct={act}
          />
        ))}
      </SectionGrid>
      {frame ? (
        <Result
          frame={frame}
          waiting={deliverAll.length}
          step={at}
          last={actions.length}
          onStep={(to) => setSession({ actions, at: to })}
        />
      ) : null}
      {frames && actions.length > 0 ? (
        <Surface aria-label="All steps" className="grid content-start gap-4">
          <SurfaceHeader>
            <SurfaceTitle>All steps</SurfaceTitle>
            <SurfaceDescription>
              Open a step to see both lists at that moment. A change made there replaces the steps
              after it. Each change gets a number one higher than any its replica has seen, and the
              number decides who wins.
            </SurfaceDescription>
          </SurfaceHeader>
          <SurfaceContent>
            <StepList
              label="Steps"
              steps={frames.map(({ did }) => did || "Both replicas start with the same list.")}
              step={at}
              onStep={(to) => setSession({ actions, at: to })}
            />
          </SurfaceContent>
        </Surface>
      ) : null}
    </PageContent>
  );
}

/** What the current step did. On a phone it stays in view while the lists scroll past. */
function Result(props: {
  frame: Frame;
  waiting: number;
  step: number;
  last: number;
  onStep(step: number): void;
}) {
  const { frame, waiting: count, step, last } = props;
  const agree = frame.view.converged;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary bg-card p-4 text-card-foreground max-md:sticky max-md:bottom-2 max-md:z-10 max-md:p-3 max-md:text-sm">
      <div
        role="status"
        aria-label="What happened"
        aria-atomic="true"
        data-converged={agree}
        className="grid min-w-0 flex-1 basis-72 gap-1"
      >
        <p className="font-medium">
          {step === 0
            ? "Both replicas show the same list."
            : agree
              ? "Both replicas agree again."
              : frame.did}
        </p>
        {step === 0 ? (
          <p>Drag an item by its handle, use its arrows, or create a conflict.</p>
        ) : (
          frame.outcome.map((text) => <p key={text}>{text}</p>)
        )}
        {count > 0 ? (
          <p className="text-muted-foreground">
            {count === 1 ? "1 change is" : `${count} changes are`} waiting. Deliver next sends a
            replica's oldest one, Deliver everything sends them all.
          </p>
        ) : null}
      </div>
      {last > 0 ? <StepButtons step={step} last={last} onStep={props.onStep} /> : null}
    </div>
  );
}

function Replica(props: {
  side: Side;
  /** Missing until the Rust module has loaded. */
  items?: Item[];
  others: Item[];
  outbox: Change[];
  onAct(action: Action): void;
}) {
  const { side, items, others, outbox, onAct } = props;
  const other = letter[otherSide[side]];
  const name = `Replica ${letter[side]}`;

  /** Moving a row can drop the focus of the button inside it. */
  const actAndKeepFocus = (event: MouseEvent<HTMLButtonElement>, action: Action) => {
    const button = event.currentTarget;
    const card = button.closest<HTMLElement>("[data-replica-card]");
    flushSync(() => onAct(action));
    (button.isConnected ? button : card)?.focus({ preventScroll: true });
  };

  return (
    <Surface
      aria-label={name}
      data-replica-card
      tabIndex={-1}
      className="grid content-start gap-4 outline-none"
    >
      <SurfaceHeader>
        <SurfaceTitle>{name}</SurfaceTitle>
      </SurfaceHeader>
      <SurfaceContent className="grid gap-5">
        <ReorderableList
          aria-label={`List of ${name}`}
          className="min-h-62 content-start"
          onReorder={({ id, toIndex }) =>
            onAct({ type: "move", side, item: String(id), index: toIndex })
          }
        >
          {items?.map((item, index) => (
            <ReorderableItem
              key={item.id}
              id={item.id}
              index={index}
              className="flex min-h-14 items-center gap-1 bg-background pr-1"
            >
              <ReorderHandle aria-label={`Drag ${item.value}`} className="cursor-grab" />
              <span className="grid min-w-0 flex-1">
                <span className="font-medium">{item.value}</span>
                <Elsewhere item={item} index={index} others={others} other={other} />
              </span>
              <Button
                size="icon"
                variant="ghost"
                className="size-10 aria-disabled:opacity-40"
                aria-label={`Move ${item.value} up`}
                aria-disabled={index === 0}
                onClick={(event) =>
                  index > 0 &&
                  actAndKeepFocus(event, { type: "move", side, item: item.id, index: index - 1 })
                }
              >
                <ArrowUpIcon />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="size-10 aria-disabled:opacity-40"
                aria-label={`Move ${item.value} down`}
                aria-disabled={index === items.length - 1}
                onClick={(event) =>
                  index < items.length - 1 &&
                  actAndKeepFocus(event, { type: "move", side, item: item.id, index: index + 1 })
                }
              >
                <ArrowDownIcon />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="size-10"
                aria-label={`Delete ${item.value}`}
                onClick={(event) => actAndKeepFocus(event, { type: "delete", side, item: item.id })}
              >
                <Trash2Icon />
              </Button>
            </ReorderableItem>
          ))}
        </ReorderableList>
        {items?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Every item is deleted here. Reset brings them back.
          </p>
        ) : null}
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Changes {other} has not received</h3>
            <Button
              variant="outline"
              disabled={outbox.length === 0}
              onClick={() => onAct({ type: "deliver", from: side })}
            >
              Deliver next to {other}
            </Button>
          </div>
          {outbox.length === 0 ? (
            <p className="text-sm text-muted-foreground">None</p>
          ) : (
            <ol aria-label={`Waiting for Replica ${other}`} className="grid gap-1 text-sm">
              {outbox.map((change, index) => (
                <li key={change.id} className="flex flex-wrap justify-between gap-x-3">
                  <span>
                    {sentence(change)}
                    {index === 0 && outbox.length > 1 ? " (next)" : ""}
                  </span>
                  <span className="text-muted-foreground">change {change.number}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </SurfaceContent>
    </Surface>
  );
}

/** Marks an item that the other replica shows in another place, or not at all. */
function Elsewhere(props: { item: Item; index: number; others: Item[]; other: string }) {
  const place = props.others.findIndex(({ id }) => id === props.item.id);
  if (place === props.index) return null;
  return (
    <span className="text-xs text-muted-foreground">
      {place < 0 ? `Not in ${props.other}` : `Number ${place + 1} in ${props.other}`}
    </span>
  );
}
