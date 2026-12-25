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

test("a conflicting move settles on both replicas after delivery", async ({ page }) => {
  await page.goto("./");
  const status = page.getByRole("status");
  await page.getByRole("button", { name: "Create a conflict" }).click();
  await expect(status).toHaveText("The replicas differ. 2 changes are waiting.");
  await page.getByRole("button", { name: "Deliver everything" }).click();
  await expect(status).toHaveText("Both replicas hold the same state.");
  const order = (name: string) =>
    page.getByRole("region", { name }).getByRole("listitem").allInnerTexts();
  expect(await order("Replica A")).toEqual(await order("Replica B"));
});

test("two algorithms show different results for the same inserts", async ({ page }) => {
  await page.goto("scenarios/");
  const values = (name: string) =>
    page.getByRole("region", { name }).locator('[data-replica="alice"] > span');
  await expect(values("Movable list")).toHaveText(["A", "B", "X", "C"]);
  await expect(values("RGA")).toHaveText(["A", "X", "B", "C"]);
  await page.getByRole("button", { name: "Two moves of one item" }).click();
  await expect(page.getByRole("region", { name: "RGA" })).toContainText("Stopped:");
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
