"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

type StepProps = { step: number; last: number; onStep(step: number): void };

/** Previous and Next. They stay focusable at the ends so that the keyboard focus is not lost. */
export function StepButtons({ step, last, onStep }: StepProps) {
  const go = (to: number) => to >= 0 && to <= last && onStep(to);
  return (
    <div className="flex gap-2">
      <Button
        variant="outline"
        className="aria-disabled:opacity-50"
        aria-disabled={step === 0}
        onClick={() => go(step - 1)}
      >
        <ChevronLeftIcon aria-hidden="true" /> Previous
      </Button>
      <Button
        variant="outline"
        className="aria-disabled:opacity-50"
        aria-disabled={step === last}
        onClick={() => go(step + 1)}
      >
        Next <ChevronRightIcon aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Every step in words. The current one is marked, and each one can be opened. */
export function StepList(props: {
  label: string;
  steps: string[];
  step: number;
  onStep(step: number): void;
}) {
  return (
    <ol aria-label={props.label} className="grid content-start">
      {props.steps.map((text, index) => (
        <li key={index}>
          <button
            type="button"
            aria-current={index === props.step ? "step" : undefined}
            onClick={() => props.onStep(index)}
            className="grid min-h-10 w-full grid-cols-[1.5rem_1fr] items-center gap-2 border-l-2 border-border px-3 py-2 text-left text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=step]:border-primary aria-[current=step]:bg-muted aria-[current=step]:font-medium aria-[current=step]:text-foreground"
          >
            <span className="tabular-nums">{index + 1}</span>
            <span>{text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
