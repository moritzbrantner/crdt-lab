import { type Page, expect, test } from "@playwright/test";
import { transition } from "xstate";

import { type Event, type State, addressOf, addresses, machine } from "../journeys/model";
import { name, planJourneys, start } from "../journeys/plan";

const { journeys } = planJourneys();

async function act(page: Page, event: Event) {
  switch (event.type) {
    case "OPEN": {
      const menu = page.getByRole("button", { name: "Menu" });
      if (await menu.isVisible()) await menu.click();
      return page.getByRole("link", { name: event.link, exact: true }).first().click();
    }
    case "PICK":
      return page.getByRole("button", { name: event.button, exact: true }).click();
    case "RESET":
      return page.getByRole("button", { name: "Reset" }).click();
    case "START OVER":
      return page.getByRole("button", { name: "Start over" }).click();
    case "FIRST STEP":
      return page.getByRole("slider").press("Home");
    case "LAST STEP":
      return page.getByRole("slider").press("End");
    case "BACK":
      return page.goBack();
    case "FORWARD":
      return page.goForward();
    case "RELOAD":
      return page.reload();
    case "CREATE CONFLICT":
      return page.getByRole("button", { name: "Create a conflict" }).click();
    case "DELIVER":
      return page.getByRole("button", { name: "Deliver everything" }).click();
  }
}

async function expectState(page: Page, state: State) {
  const address = addressOf(state);
  const shown = addresses[address]!;
  await expect(page).toHaveURL((url) => url.pathname + url.search === `/crdt-lab${address}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(shown.heading);
  if (shown.pressed) {
    await expect(page.getByRole("main").locator('[aria-pressed="true"]')).toHaveText(shown.pressed);
  }
  for (const [region, text] of shown.texts ?? []) {
    await expect(page.getByRole("region", { name: region, exact: true })).toContainText(text);
  }
  if (shown.alice) {
    const list = page.getByRole("region", { name: "Movable list" });
    await expect(list.locator('[data-replica="alice"] > span')).toHaveText(shown.alice);
  }
  if (address === "/") {
    await expect(page.getByRole("status", { name: "What happened" })).toContainText(
      {
        fresh: "Both replicas show the same list.",
        conflict: "2 changes are waiting.",
        settled: "Charlie: B's move to the bottom wins over A's move to the top.",
      }[state.context.replicas],
    );
  }
}

test.describe.configure({ mode: "parallel" });

for (const [index, journey] of journeys.entries()) {
  test(`journey ${index + 1} of ${journeys.length}`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("./");
    let state: State = start;
    await expectState(page, state);
    for (const event of journey) {
      state = transition(machine, state, event)[0];
      await test.step(name(event), async () => {
        await act(page, event);
        await expectState(page, state);
      });
    }
    expect(problems).toEqual([]);
  });
}

test("a broken link shows the default instead of failing", async ({ page }) => {
  await page.goto("scenarios/?scenario=nope&step=999");
  await expect(page.locator('main [aria-pressed="true"]')).toHaveText("Two inserts at one spot");
  await expect(page.getByRole("region", { name: "RGA" })).toContainText(
    "Alice and Bob see the same list.",
  );
  await page.goto("benchmarks/?workload=nope");
  await expect(page.locator('main [aria-pressed="true"]')).toHaveText("Append");
});
