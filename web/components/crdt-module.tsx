"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { useCallback, useEffect, useState } from "react";

import { loadCrdt } from "../lib/crdt";

export type ModuleState = "loading" | "ready" | "failed";

/** Loads the Rust module for a page, and again when the visitor asks for it. */
export function useCrdtModule(): [ModuleState, () => void] {
  const [state, setState] = useState<ModuleState>("loading");
  const load = useCallback(() => {
    setState("loading");
    loadCrdt().then(
      () => setState("ready"),
      () => setState("failed"),
    );
  }, []);
  useEffect(load, [load]);
  return [state, load];
}

/** Says that the module is loading, or that it failed and what to do about it. */
export function ModuleNotice({ state, retry }: { state: ModuleState; retry(): void }) {
  if (state === "loading") {
    return <p role="status">Loading the code that merges the lists.</p>;
  }
  if (state === "ready") return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive p-4"
    >
      <p className="min-w-0 flex-1 basis-60">
        The code that merges the lists did not load, so the lists stay empty. Check your connection.
        The browser must also allow WebAssembly.
      </p>
      <Button onClick={retry}>Try again</Button>
    </div>
  );
}
