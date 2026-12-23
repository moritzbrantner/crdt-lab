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
  SurfaceHeader,
  SurfaceTitle,
} from "@moritzbrantner/ui/shell";
import { Button } from "@moritzbrantner/ui/components/stable/button";
import { ArrowDownIcon, ArrowUpIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  type Item,
  type ListView,
  type Operation,
  type Side,
  TwoReplicaListLab,
  describeOperation,
  loadCrdt,
  readView,
} from "../lib/crdt";

const names: Record<Side, string> = { left: "Replica A", right: "Replica B" };

export function TwoReplicas() {
  const lab = useRef<TwoReplicaListLab>(null);
  const [view, setView] = useState<ListView>();
  const [error, setError] = useState<string>();

  const act = (change: (current: TwoReplicaListLab) => void) => {
    if (!lab.current) return;
    try {
      change(lab.current);
      setError(undefined);
    } catch (cause) {
      setError(String(cause));
    }
    setView(readView(lab.current));
  };
  const restart = () => {
    lab.current?.free();
    lab.current = new TwoReplicaListLab();
    setView(readView(lab.current));
    setError(undefined);
  };

  useEffect(() => {
    let live = true;
    loadCrdt().then(
      () => live && restart(),
      (cause: unknown) => live && setError(`The Rust module did not load: ${String(cause)}`),
    );
    return () => {
      live = false;
      lab.current?.free();
      lab.current = null;
    };
  }, []);

  const pending = view ? view.leftOutbox.length + view.rightOutbox.length : 0;

  return (
    <PageContent>
      <PageHeader>
        <div>
          <PageTitle>Reorder one list on two replicas</PageTitle>
          <PageDescription>
            Moves apply locally first. Deliver them later and see which one wins.
          </PageDescription>
        </div>
        <PageActions>
          <Button
            disabled={!view}
            onClick={() => {
              restart();
              act((current) => {
                current.move_item("left", "charlie", 0);
                current.move_item("right", "charlie", 3);
              });
            }}
          >
            Create a conflict
          </Button>
          <Button
            variant="outline"
            disabled={pending === 0}
            onClick={() => act((current) => current.deliver_all())}
          >
            Deliver everything
          </Button>
          <Button variant="outline" disabled={!view} onClick={restart}>
            Reset
          </Button>
        </PageActions>
      </PageHeader>
      <p role="status" data-converged={view?.converged} className="text-sm">
        {!view
          ? "Loading the Rust module"
          : view.converged
            ? "Both replicas hold the same state."
            : pending > 0
              ? `The replicas differ. ${pending} ${pending === 1 ? "change is" : "changes are"} waiting.`
              : "The replicas differ although nothing is waiting."}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <SectionGrid columns="two">
        {(["left", "right"] as const).map((side) => (
          <Replica
            key={side}
            side={side}
            items={view?.[side].items ?? []}
            outbox={view?.[`${side}Outbox`] ?? []}
            onMove={(item, index) => act((current) => current.move_item(side, item, index))}
            onDelete={(item) => act((current) => current.delete_item(side, item))}
            onDeliver={() => act((current) => current.deliver_next(side))}
          />
        ))}
      </SectionGrid>
    </PageContent>
  );
}

function Replica(props: {
  side: Side;
  items: Item[];
  outbox: Operation[];
  onMove(item: string, index: number): void;
  onDelete(item: string): void;
  onDeliver(): void;
}) {
  const { side, items, outbox } = props;
  const other = names[side === "left" ? "right" : "left"];
  return (
    <Surface aria-label={names[side]} className="grid content-start gap-4">
      <SurfaceHeader>
        <SurfaceTitle>{names[side]}</SurfaceTitle>
      </SurfaceHeader>
      <SurfaceContent className="grid gap-5">
        <ol className="grid min-h-52 content-start gap-2">
          {items.map((item, index) => (
            <li
              key={item.id}
              className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1"
            >
              <span className="flex-1 font-medium">{item.value}</span>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Move ${item.value} up`}
                disabled={index === 0}
                onClick={() => props.onMove(item.id, index - 1)}
              >
                <ArrowUpIcon />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Move ${item.value} down`}
                disabled={index === items.length - 1}
                onClick={() => props.onMove(item.id, index + 1)}
              >
                <ArrowDownIcon />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Delete ${item.value}`}
                onClick={() => props.onDelete(item.id)}
              >
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ol>
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Waiting for {other}</h3>
            <Button
              size="sm"
              variant="outline"
              disabled={outbox.length === 0}
              onClick={props.onDeliver}
            >
              Deliver next
            </Button>
          </div>
          {outbox.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing waiting</p>
          ) : (
            <ul className="grid gap-1 font-mono text-xs">
              {outbox.map((operation) => (
                <li key={`${operation.timestamp.replica}:${operation.timestamp.counter}`}>
                  {describeOperation(operation)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </SurfaceContent>
    </Surface>
  );
}
