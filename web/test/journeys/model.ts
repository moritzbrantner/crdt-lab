import { type SnapshotFrom, setup } from "xstate";

/**
 * What a visitor can do and what they must then see, written by hand. It imports
 * nothing from the site, so a wrong page cannot make its own expectation wrong.
 */

type Shown = { heading: string; pressed?: string; texts?: [region: string, text: string][] };

const replicas = "Reorder one list on two replicas";
const comparison = "One conflict, two algorithms";
const benchmarks = "What keeping the order costs";

const scenario = (pressed: string, movable: string, rga: string): Shown => ({
  heading: comparison,
  pressed,
  texts: [
    ["Movable list", movable],
    ["RGA", rga],
  ],
});
const same = "Alice and Bob see the same list.";
const first = "Alice and Bob see different lists.";
const noMove = "RGA has no way to move an item.";

/** Every address in the site. `alice` is the order Alice's movable list must end with. */
export const addresses: Record<string, Shown & { alice?: string[] }> = {
  "/": { heading: replicas },
  "/scenarios/": {
    ...scenario("Two inserts at one spot", same, same),
    alice: ["A", "B", "X", "C"],
  },
  "/scenarios/?step=1": scenario("Two inserts at one spot", first, first),
  "/scenarios/?scenario=concurrent-move": {
    ...scenario("Two moves of one item", same, noMove),
    alice: ["A", "B", "C"],
  },
  "/scenarios/?scenario=concurrent-move&step=1": scenario("Two moves of one item", first, first),
  "/scenarios/?scenario=move-delete": {
    ...scenario("Move against delete", same, noMove),
    alice: ["A", "C"],
  },
  "/scenarios/?scenario=move-delete&step=1": scenario("Move against delete", first, first),
  "/scenarios/?scenario=reordered-duplicate-delivery": {
    ...scenario("Late and repeated messages", same, same),
    alice: ["A", "B", "C"],
  },
  "/scenarios/?scenario=reordered-duplicate-delivery&step=1": scenario(
    "Late and repeated messages",
    first,
    first,
  ),
  "/benchmarks/": { heading: benchmarks, pressed: "Append" },
  "/benchmarks/?workload=mixed": { heading: benchmarks, pressed: "Insert and delete" },
};

export type Event =
  | { type: "OPEN"; link: string; to: string }
  | { type: "PICK"; button: string; to: string }
  | { type: "START OVER" | "FIRST STEP" | "LAST STEP" | "BACK" | "FORWARD" | "RELOAD" }
  | { type: "CREATE CONFLICT" | "DELIVER" | "RESET" };

export const events: Event[] = [
  { type: "OPEN", link: "Two replicas", to: "/" },
  { type: "OPEN", link: "Scenarios", to: "/scenarios/" },
  { type: "OPEN", link: "Benchmarks", to: "/benchmarks/" },
  ...Object.entries(addresses)
    .filter(([address, { pressed }]) => pressed && !address.includes("step="))
    .map(([to, { pressed }]) => ({ type: "PICK" as const, button: pressed!, to })),
  { type: "START OVER" },
  { type: "FIRST STEP" },
  { type: "LAST STEP" },
  { type: "BACK" },
  { type: "FORWARD" },
  { type: "RELOAD" },
  { type: "CREATE CONFLICT" },
  { type: "DELIVER" },
  { type: "RESET" },
];

/** Longest history the model follows. Four let every page be followed by any other. */
const depth = 4;

/** What the two replicas show. */
type Replicas = "fresh" | "conflict" | "settled";
type Context = { history: string[]; at: number; replicas: Replicas };
const address = ({ history, at }: Context) => history[at]!;
const path = (to: string) => to.split("?")[0]!;
const withoutStep = (to: string) => to.replace(/[?&]step=1$/, "");
const withFirstStep = (to: string) => `${to}${to.includes("?") ? "&" : "?"}step=1`;

function visit(context: Context, to: string): Context {
  if (to === address(context)) return context;
  const history = [...context.history.slice(0, context.at + 1), to];
  return { history, at: history.length - 1, replicas: "fresh" };
}

function replace(context: Context, to: string): Context {
  return { ...context, history: context.history.with(context.at, to) };
}

const site = setup({ types: { context: {} as Context, events: {} as Event } });
const move = (next: (context: Context, event: Event) => Context) =>
  site.assign(({ context, event }) => next(context, event));
const to = (event: Event) => ("to" in event ? event.to : "");
const fits = (context: Context, event: Event) =>
  to(event) === address(context) || context.at + 1 < depth;

export const machine = site.createMachine({
  context: { history: ["/"], at: 0, replicas: "fresh" },
  on: {
    OPEN: {
      guard: ({ context, event }) => fits(context, event),
      actions: move((context, event) => visit(context, to(event))),
    },
    PICK: {
      guard: ({ context, event }) =>
        path(address(context)) === path(event.to) && fits(context, event),
      actions: move((context, event) => visit(context, to(event))),
    },
    "FIRST STEP": {
      guard: ({ context }) =>
        path(address(context)) === "/scenarios/" && !address(context).includes("step="),
      actions: move((context) => replace(context, withFirstStep(address(context)))),
    },
    "START OVER": {
      guard: ({ context }) =>
        path(address(context)) === "/scenarios/" && !address(context).includes("step="),
      actions: move((context) => replace(context, withFirstStep(address(context)))),
    },
    "LAST STEP": {
      guard: ({ context }) => address(context).includes("step="),
      actions: move((context) => replace(context, withoutStep(address(context)))),
    },
    BACK: {
      guard: ({ context }) => context.at > 0,
      actions: move((context) => ({ ...context, at: context.at - 1, replicas: "fresh" })),
    },
    FORWARD: {
      guard: ({ context }) => context.at + 1 < context.history.length,
      actions: move((context) => ({ ...context, at: context.at + 1, replicas: "fresh" })),
    },
    RELOAD: { actions: move((context) => ({ ...context, replicas: "fresh" })) },
    "CREATE CONFLICT": {
      guard: ({ context }) => address(context) === "/",
      actions: move((context) => ({ ...context, replicas: "conflict" })),
    },
    DELIVER: {
      guard: ({ context }) => context.replicas === "conflict",
      actions: move((context) => ({ ...context, replicas: "settled" })),
    },
    RESET: {
      guard: ({ context }) => context.replicas !== "fresh",
      actions: move((context) => ({ ...context, replicas: "fresh" })),
    },
  },
});

export type State = SnapshotFrom<typeof machine>;
export const addressOf = (state: State) => address(state.context);
/** What the visitor sees, without the history behind it. */
export const screenOf = (state: State) =>
  addressOf(state) + (state.context.replicas === "fresh" ? "" : ` ${state.context.replicas}`);
