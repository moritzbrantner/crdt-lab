import {
  type ListItem,
  type ListView,
  type Operation,
  type Side,
  TwoReplicaListLab,
  readView,
} from "./crdt";

export type Action =
  | { type: "move"; side: Side; item: string; index: number }
  | { type: "delete"; side: Side; item: string }
  | { type: "deliver"; from: Side };

/** One edit in words, with the facts from the Rust operation that explain its outcome. */
export type Change = {
  id: string;
  side: Side;
  item: string;
  name: string;
  /** "to the top" for a move, nothing for a delete. */
  where?: string;
  position?: number[];
  number: number;
  /** This edit is the nth of its replica, which had received `known` edits of the other. */
  nth: number;
  known: number;
};

export type Frame = {
  view: ListView;
  /** Every edit so far. */
  changes: Change[];
  /** What this step did, in one sentence. */
  did: string;
  /** What came of it. */
  outcome: string[];
};

export const letter: Record<Side, string> = { left: "A", right: "B" };
export const otherSide: Record<Side, Side> = { left: "right", right: "left" };
const sides = ["left", "right"] as const;

const operationId = ({ timestamp }: Operation) => `${timestamp.replica}:${timestamp.counter}`;

/** Runs the actions through a new Rust lab. The first frame is the untouched list. */
export function play(actions: Action[]): Frame[] {
  const lab = new TwoReplicaListLab();
  const read = () => readView(lab);
  const frames: Frame[] = [{ view: read(), changes: [], did: "", outcome: [] }];
  let settledChanges = 0;
  try {
    for (const action of actions) {
      const { view: before, changes } = frames.at(-1)!;
      if (action.type === "deliver") {
        const change = waiting(before, changes, action.from)[0]!;
        lab.deliver_next(action.from);
        const view = read();
        const to = otherSide[action.from];
        frames.push({
          view,
          changes,
          did: `${letter[to]} received this change: ${sentence(change)}.`,
          outcome: view.converged
            ? settle(view, changes.slice(settledChanges))
            : [arrival(before, view, changes, change)],
        });
        if (view.converged) settledChanges = changes.length;
        continue;
      }
      const { side, item } = action;
      const other = otherSide[side];
      if (action.type === "move") lab.move_item(side, item, action.index);
      else lab.delete_item(side, item);
      const view = read();
      const change = describeChange(action, before, view, changes);
      frames.push({
        view,
        changes: [...changes, change],
        did: `${sentence(change)}.`,
        outcome: [
          waiting(view, changes, other).some((rival) => rival.item === item)
            ? `${letter[other]} changed ${change.name} too, and neither knows about the other. Deliver both changes to see which one wins.`
            : `Replica ${letter[side]} already shows it. ${letter[other]} does not.`,
        ],
      });
    }
    return frames;
  } finally {
    lab.free();
  }
}

/** The edits that `side` made and the other replica has not received, oldest first. */
export function waiting(view: ListView, changes: Change[], side: Side): Change[] {
  return view[`${side}Outbox`].flatMap(
    (operation) => changes.find(({ id }) => id === operationId(operation)) ?? [],
  );
}

export function sentence({ side, name, where }: Change): string {
  return where ? `${letter[side]} moved ${name} ${where}` : `${letter[side]} deleted ${name}`;
}

const noun = ({ side, where }: Change) =>
  where ? `${letter[side]}'s move ${where}` : `${letter[side]}'s delete`;

function describeChange(
  action: Exclude<Action, { type: "deliver" }>,
  before: ListView,
  after: ListView,
  changes: Change[],
): Change {
  const { side, item } = action;
  const other = otherSide[side];
  const operation = after[`${side}Outbox`].at(-1)!;
  const old = before[side].items;
  const items = after[side].items;
  const made = (by: Side) => changes.filter((change) => change.side === by).length;
  return {
    id: operationId(operation),
    side,
    item,
    name: old.find(({ id }) => id === item)?.value ?? item,
    where: action.type === "move" ? place(old, items, item) : undefined,
    position: items.find(({ id }) => id === item)?.position,
    number: operation.timestamp.counter,
    nth: made(side),
    known: made(other) - before[`${other}Outbox`].length,
  };
}

function place(old: ListItem[], items: ListItem[], item: string): string {
  const index = items.findIndex(({ id }) => id === item);
  if (index === 0) return "to the top";
  if (index === items.length - 1) return "to the bottom";
  return index < old.findIndex(({ id }) => id === item)
    ? `above ${items[index + 1]!.value}`
    : `below ${items[index - 1]!.value}`;
}

/** Neither replica had received the other's edit when it made its own. */
const independent = (one: Change, two: Change) => one.nth >= two.known && two.nth >= one.known;

/** Which of these edits the replica's list shows. Rust decided; this only reads the result. */
function shown(items: ListItem[], candidates: Change[]): Change[] {
  const item = items.find(({ id }) => id === candidates[0]?.item);
  return candidates.filter(({ where, position }) =>
    item ? where && position?.join() === item.position.join() : !where,
  );
}

function arrival(before: ListView, after: ListView, changes: Change[], change: Change): string {
  const to = otherSide[change.side];
  const rivals = changes.filter(
    (other) => other.side === to && other.item === change.item && independent(other, change),
  );
  const result = verdict(after[to].items, change, rivals.at(-1));
  if (result) return result;
  const order = (view: ListView) => view[to].items.map(({ id }) => id).join();
  return order(before) === order(after)
    ? `${letter[to]}'s list already had this order.`
    : `${letter[to]}'s list now shows it.`;
}

/** Once both replicas agree: what became of each item that both had changed. */
function settle(view: ListView, changes: Change[]): string[] {
  const results = [...new Set(changes.map(({ item }) => item))].flatMap((item) => {
    const [left, right] = sides.map((side) =>
      changes.findLast((change) => change.item === item && change.side === side),
    );
    return (left && right && verdict(view.left.items, left, right)) || [];
  });
  return results.length > 0
    ? results
    : ["No item was changed on both sides at once, so every change counts."];
}

function verdict(items: ListItem[], one: Change, two: Change | undefined): string | undefined {
  if (!two || !independent(one, two)) return undefined;
  const winners = shown(items, [one, two]);
  if (winners.length === 2) return `Both sides did the same to ${one.name}.`;
  const winner = winners[0];
  if (!winner) return undefined;
  const loser = winner === one ? two : one;
  return `${one.name}: ${noun(winner)} wins over ${noun(loser)}. ${reason(winner, loser)}`;
}

function reason(winner: Change, loser: Change): string {
  return winner.number === loser.number
    ? `Both are change number ${winner.number}, and the later letter wins a tie.`
    : `The higher change number wins: ${winner.number} against ${loser.number}.`;
}
