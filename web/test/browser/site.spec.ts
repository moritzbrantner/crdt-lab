import { type Page, expect, test } from "@playwright/test";

const problems = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const found: string[] = [];
  problems.set(page, found);
  page.on("pageerror", (error) => found.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") found.push(message.text());
  });
});

test.afterEach(async ({ page }) => {
  expect(problems.get(page)).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

const result = (page: Page) => page.getByRole("status", { name: "What happened" });
const order = async (page: Page, replica: string) =>
  (
    await page
      .getByRole("list", { name: `List of Replica ${replica}` })
      .getByRole("listitem")
      .allInnerTexts()
  ).map((text) => text.split("\n")[0]);

test("a conflicting move settles on both replicas after delivery", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Create a conflict" }).click();
  await expect(result(page)).toContainText("2 changes are waiting.");
  await expect(page.getByRole("list", { name: "Waiting for Replica B" })).toContainText(
    "A moved Charlie to the top",
  );
  await page.getByRole("button", { name: "Deliver everything" }).click();
  await expect(result(page)).toContainText("Both replicas agree again.");
  await expect(result(page)).toContainText("Charlie: B's move to the bottom wins");
  expect(await order(page, "A")).toEqual(["Alpha", "Bravo", "Delta", "Charlie"]);
  expect(await order(page, "B")).toEqual(await order(page, "A"));
});

test("the steps of a conflict can be replayed", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Create a conflict" }).click();
  await page.getByRole("button", { name: "Deliver next to B" }).click();
  await expect(result(page)).toContainText("B received this change: A moved Charlie to the top.");
  await page.getByRole("button", { name: "Deliver next to A" }).click();
  await expect(result(page)).toContainText("Both replicas agree again.");
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(result(page)).toContainText("1 change is waiting.");
  await page
    .getByRole("list", { name: "Steps" })
    .getByRole("button", { name: /A moved Charlie to the top/ })
    .first()
    .click();
  expect(await order(page, "A")).toEqual(["Charlie", "Alpha", "Bravo", "Delta"]);
  expect(await order(page, "B")).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
});

test("an item moves by dragging and by its arrows", async ({ page }) => {
  await page.goto("./");
  const replica = page.getByRole("region", { name: "Replica A" });
  const handle = replica.getByRole("button", { name: "Drag Alpha" });
  const from = (await handle.boundingBox())!;
  const to = (await replica.getByRole("button", { name: "Drag Charlie" }).boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y + 40, { steps: 5 });
  await page.mouse.move(to.x + 20, to.y + 24, { steps: 10 });
  await page.mouse.up();
  await expect(result(page)).toContainText("A moved Alpha below Charlie.");
  await expect.poll(() => order(page, "A")).toEqual(["Bravo", "Charlie", "Alpha", "Delta"]);

  const down = replica.getByRole("button", { name: "Move Alpha down" });
  await down.press("Enter");
  await expect(result(page)).toContainText("A moved Alpha to the bottom.");
  await expect(down).toBeFocused();
});

test("an item can be picked up and moved with the keyboard", async ({ page }) => {
  await page.goto("./");
  const handle = page
    .getByRole("region", { name: "Replica B" })
    .getByRole("button", { name: "Drag Delta" });
  await handle.press("Space");
  await expect(handle).toHaveAttribute("data-dragging", "true");
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => order(page, "B")).toEqual(["Alpha", "Bravo", "Delta", "Charlie"]);
  await page.keyboard.press("Space");
  await expect(result(page)).toContainText("B moved Delta above Charlie.");
});

test("the visitor can load the merge code again after it failed", async ({ page }) => {
  await page.route("**/*.wasm", (route) => route.abort());
  await page.goto("./");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("did not load");
  await expect(page.getByRole("button", { name: "Create a conflict" })).toBeDisabled();
  await page.unroute("**/*.wasm");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(result(page)).toContainText("Both replicas show the same list.");
  // The browser reports the request that this test blocked.
  problems.set(
    page,
    problems.get(page)!.filter((text) => !text.includes("net::ERR_FAILED")),
  );
});

test("two algorithms show different results for the same inserts", async ({ page }) => {
  await page.goto("scenarios/");
  const values = (name: string) =>
    page.getByRole("region", { name }).locator('[data-replica="alice"] > span');
  await expect(values("Movable list")).toHaveText(["A", "B", "X", "C"]);
  await expect(values("RGA")).toHaveText(["A", "X", "B", "C"]);
  await page.getByRole("button", { name: "Two moves of one item" }).click();
  await expect(page.getByRole("region", { name: "RGA" })).toContainText(
    "Stopped at step 8. RGA has no way to move an item.",
  );
});

test("a scenario is followed step by step", async ({ page }) => {
  await page.goto("scenarios/?step=6");
  const current = page.getByRole("list", { name: "Steps" }).locator('[aria-current="step"]');
  await expect(current).toContainText("Alice adds B");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(current).toContainText("Bob adds X");
  await expect(page).toHaveURL(/step=7/);
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(current).toContainText("Alice adds B");
});

test("the page links to the other labs", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Labs" }).click();
  await expect(
    page.getByRole("dialog", { name: "Labs" }).getByRole("link", { name: /Cloth Lab/ }),
  ).toHaveAttribute("href", "https://moritzbrantner.github.io/cloth-lab/");
});

test("every page names this lab in its tab and its link preview", async ({ page }) => {
  for (const [address, title] of [
    ["./", "Two replicas · CRDT Lab"],
    ["scenarios/", "Scenarios · CRDT Lab"],
    ["benchmarks/", "Benchmarks · CRDT Lab"],
  ] as const) {
    await page.goto(address);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      "https://moritzbrantner.github.io/ui/previews/crdt-lab.png",
    );
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", /^data:image\/svg/);
  }
});

test("the benchmarks read out both algorithms at a chosen size", async ({ page }) => {
  await page.goto("benchmarks/");
  const surface = page.getByRole("region", { name: "Bytes sent" });
  const legend = surface.locator("figcaption");

  for (const line of await surface.locator("polyline").all()) {
    await expect(line).not.toHaveCSS("stroke", "none");
  }
  await surface.getByRole("slider").press("Home");
  await expect(legend).toContainText("Edits 64");
  await surface.getByRole("slider").press("End");
  await expect(legend).toContainText("Edits 1,024");
  // The chart and the table show the same committed counts.
  const largest = page.getByRole("row").filter({ has: page.getByText("1,024", { exact: true }) });
  await expect(largest).toHaveCount(2);
  for (const bytes of await largest.locator("td:last-child").allInnerTexts()) {
    await expect(legend).toContainText(bytes);
  }
});
