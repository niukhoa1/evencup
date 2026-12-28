import practice from "../src/data/practice.json" with { type: "json" };
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const sizes = [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }];

const pour = (page: Page) => page.getByRole("button", { name: "Pour your 100 into all twelve cups" });
const openMonth = async (page: Page) => {
  await page.getByRole("button", { name: "Fill the rest at random" }).click();
  await page.getByRole("button", { name: "Open the cups" }).click();
  await expect(page.locator("[data-result]")).toBeVisible();
};
/** Waits until nothing moves, then checks contrast, names and roles. */
const accessible = async (page: Page) => {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
};

for (const size of sizes) {
  test(`${size.width}: every state is accessible and fits the screen`, async ({ page }) => {
    await page.setViewportSize(size);
    const problems: string[] = [];
    page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    page.on("pageerror", (e) => problems.push(e.message));
    page.on("request", (r) => { if (new URL(r.url()).host !== "127.0.0.1:4173") problems.push(`outside request ${r.url()}`); });
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    await page.goto("/");
    await accessible(page); await fits();
    await page.getByRole("radio", { name: "What really happened" }).click();
    await pour(page).click();
    await page.getByRole("button", { name: "Only us", exact: true }).click();
    await accessible(page); await fits();
    await openMonth(page);
    await page.getByText("This month’s public record").click();
    await accessible(page); await fits();
    await page.getByRole("button", { name: "See the shared list" }).click();
    await accessible(page); await fits();
    expect(problems).toEqual([]);
  });
}

test("the answers are requested only when the cups are opened", async ({ page }) => {
  const files: string[] = [];
  page.on("request", (r) => files.push(r.url()));
  await page.goto("/");
  await expect(page.getByRole("radio", { name: "On a shared list" })).toBeDisabled();
  await pour(page).click();
  await page.getByRole("button", { name: "Fill the rest at random" }).click();
  expect(files.some((f) => f.includes("answers"))).toBe(false);
  await page.getByRole("button", { name: "Open the cups" }).click();
  await expect(page.getByText("Your browser checked the hash")).toBeVisible();
  expect(files.some((f) => f.includes("answers"))).toBe(true);
});

test("three months add up, and an opened month keeps its score", async ({ page }) => {
  await page.goto("/");
  await pour(page).click();
  let sum = 0;
  for (const month of [1, 2, 3]) {
    await openMonth(page);
    sum += parseInt(await page.locator("[data-result]").innerText());
    if (month < 3) await page.getByRole("button", { name: `Try month ${month + 1}` }).click();
  }
  await expect(page.getByText(`3 months together: ${sum} of 36.`)).toBeVisible();
  const third = await page.locator("[data-result]").innerText();
  await page.getByRole("radio", { name: "Month 1" }).click();
  await expect(page.locator("[data-result]")).toBeVisible();
  await page.getByRole("radio", { name: "Month 3" }).click();
  await expect(page.locator("[data-result]")).toHaveText(third);
});

test("the whole test works with the keyboard", async ({ page }) => {
  await page.goto("/");
  await pour(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Only us", exact: true })).toBeFocused();
  for (let i = 0; i < 12; i++) await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Open the cups" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-result]")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "What a shared list tells everyone on it" })).toBeFocused();
  await page.getByRole("radio", { name: "On a shared list" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("[data-result]")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("12 of 12, for every charity that can read it")).toBeVisible();
});

test("a pour can be dragged, and letting go early puts the measure back", async ({ page }) => {
  await page.goto("/");
  const box = async () => (await pour(page).boundingBox())!;
  await pour(page).scrollIntoViewIfNeeded();
  const drag = async (by: number) => {
    const b = await box();
    await page.mouse.move(b.x + b.width * 0.6, b.y + 60);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.6 - by, b.y + 60, { steps: 6 });
    await page.mouse.up();
  };
  await drag(40);
  await page.waitForTimeout(1200);
  await expect(pour(page)).toHaveAttribute("data-phase", "ready");
  await drag(130);
  await expect(page.getByRole("heading", { name: /^Card \d+$/ })).toBeVisible();
});

test("a failed download can be repeated", async ({ page }) => {
  await page.goto("/");
  await page.route(/answers/, (r) => r.abort());
  await pour(page).click();
  await page.getByRole("button", { name: "Fill the rest at random" }).click();
  await page.getByRole("button", { name: "Open the cups" }).click();
  await expect(page.getByRole("alert")).toContainText("could not be loaded");
  await expect(page.getByRole("button", { name: "Open the cups" })).toBeFocused();
  await page.unroute(/answers/);
  await page.getByRole("button", { name: "Open the cups" }).click();
  await expect(page.locator("[data-result]")).toBeVisible();
});

test("with reduced motion everything opens at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Replay the record" })).toBeHidden();
  await pour(page).click();
  await openMonth(page);
  const delays = await page.locator(".tile *").evaluateAll((all) => all.map((e) => getComputedStyle(e).transitionDelay).filter((d) => !/^0s(, 0s)*$/.test(d)));
  expect(delays).toEqual([]);
});

test("the public season lists its transactions", async ({ page }) => {
  await page.goto("/#live");
  await page.getByText(/^All \d+ transactions$/).click();
  const links = page.locator("#live ol a");
  await expect(links.first()).toBeVisible();
  for (const href of await links.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))) expect(href).toMatch(/^https:\/\/testnet\.bscscan\.com\/tx\/0x[0-9a-f]{64}$/);
  await accessible(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("the cup stops at its line", async ({ page }) => {
  await page.goto("/");
  const slip = page.locator(".paper__sum");
  await expect(slip).toHaveText("200 test dollars");
  await page.getByRole("switch", { name: "Clinic" }).click();
  await expect(slip).toHaveText("200 test dollars");
  await page.getByRole("switch", { name: "Food bank" }).click();
  await expect(slip).toHaveText("100 test dollars");
  await page.getByRole("switch", { name: "Refugee project" }).click();
  await expect(slip).toHaveText("0 test dollars");
});

for (const path of ["/", "/live/", ...(practice ? ["/send/"] : [])]) for (const size of sizes) {
  test(`${path} ${size.width}: nothing moves while the page loads`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.route(/publicnode\.com|bnbchain\.org/, (r) => r.abort()); // live.spec.ts answers for the nodes
    await page.route("**/*.woff2", async (r) => { await new Promise((go) => setTimeout(go, 300)); await r.continue(); }); // so the fallback font is always seen first
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    const shift = await page.evaluate(() => new Promise<{ sum: number; what: string[] }>((done) => {
      let sum = 0;
      const what: string[] = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as any[]) { sum += e.value; what.push(...e.sources.map((s: any) => `${s.node?.className || s.node?.nodeName} ${s.previousRect.y}>${s.currentRect.y}`)); }
      }).observe({ type: "layout-shift", buffered: true });
      setTimeout(() => done({ sum, what }), 200);
    }));
    expect(shift.sum, shift.what.join(", ")).toBeLessThan(0.005);
  });
}

for (const size of sizes) {
  test(`${size.width}: links on the page lead to the right place`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    for (const [link, heading] of [["Who can open what", "Who can open what"], ["See if you can tell", "Can you tell who helped?"]]) {
      await page.evaluate(() => scrollTo(0, 0));
      await page.getByRole("link", { name: link }).first().click();
      const title = page.getByRole("heading", { name: heading });
      await expect(title).toBeInViewport();
      await page.waitForTimeout(700);
      const top = await title.evaluate((e) => e.getBoundingClientRect().top);
      expect(top, link).toBeGreaterThanOrEqual(0);
      expect(top, link).toBeLessThan(size.height / 2);
      // A jump by estimated heights is only wrong now and then, so also check that no section is still an estimate.
      expect(await page.locator("main > section").evaluateAll((all) => all.filter((e) => getComputedStyle(e).contentVisibility !== "visible").map((e) => e.id))).toEqual([]);
    }
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the page can still be read", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Try to find out who helped." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Who can open what" })).toBeVisible();
  });
});
