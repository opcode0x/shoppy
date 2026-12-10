import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { chromium } from "playwright";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(web, "../..");
const directory = await mkdtemp(path.join(tmpdir(), "shoppy-web-e2e-"));
const artifacts = path.join(root, "dist/web-qa");
await mkdir(artifacts, { recursive: true });
const freePort = () =>
  new Promise((resolve) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
const apiPort = await freePort();
const webPort = await freePort();
const origin = `http://localhost:${webPort}`;
const env = {
  ...process.env,
  DATABASE_URL: "",
  DATABASE_PATH: path.join(directory, "test.sqlite"),
  BETTER_AUTH_URL: origin,
  BETTER_AUTH_TRUSTED_ORIGINS: origin,
  BETTER_AUTH_SECRET: "isolated-web-test-secret-at-least-32-characters",
  NODE_ENV: "development",
  HOST: "127.0.0.1",
  PORT: String(apiPort),
  SHOPPY_API_URL: `http://127.0.0.1:${apiPort}`,
  NEXT_TELEMETRY_DISABLED: "1",
};
const migration = spawnSync(
  process.execPath,
  [
    path.join(root, "node_modules/auth/dist/index.mjs"),
    "migrate",
    "--config",
    "./src/auth.ts",
    "-y",
  ],
  { cwd: path.join(root, "apps/api"), env, encoding: "utf8" },
);
assert.equal(migration.status, 0, migration.stderr);
const fixture = spawnSync(
  process.execPath,
  [
    "--import",
    "tsx",
    "--input-type=module",
    "-e",
    'const {prepareDatabase,db}=await import("./src/db.ts");await prepareDatabase();const {addUser}=await import("./src/users.ts");await addUser("Web Tester","web@example.test","test-password-for-isolated-db");await addUser("Shopping Friend","friend@example.test","test-password-for-isolated-db");await db.destroy();',
  ],
  { cwd: path.join(root, "apps/api"), env, encoding: "utf8" },
);
assert.equal(fixture.status, 0, fixture.stderr);
let logs = "";
const start = (args, cwd, extraEnv = {}) => {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...env, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (value) => {
    logs += value;
  });
  child.stderr.on("data", (value) => {
    logs += value;
  });
  return child;
};
const api = start(
  ["--import", "tsx", "src/server.ts"],
  path.join(root, "apps/api"),
);
const next = start(
  [
    path.join(root, "node_modules/next/dist/bin/next"),
    "start",
    "--port",
    String(webPort),
  ],
  web,
  { NODE_ENV: "production" },
);
let browser;
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if (
        (await fetch(`${origin}/sign-in`)).ok &&
        (await fetch(`http://127.0.0.1:${apiPort}/health`)).ok
      )
        break;
    } catch {}
    if (attempt === 99) throw new Error(`Servers did not start: ${logs}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const signIn = async (
    target,
    email,
    password = "test-password-for-isolated-db",
  ) => {
    await target.getByLabel("Email address", { exact: true }).fill(email);
    await target.getByLabel("Password", { exact: true }).fill(password);
    const submit = async () => {
      const responsePromise = target.waitForResponse(
        (response) =>
          response.url().endsWith("/api/auth/sign-in/email") &&
          response.request().method() === "POST",
      );
      await target
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
      return responsePromise;
    };
    let result = await submit();
    if (result.status() === 429) {
      // Exercise the existing security limit rather than disabling it in the fixture.
      await target
        .getByText("Too many requests. Please try again later.", {
          exact: true,
        })
        .waitFor();
      await new Promise((resolve) => setTimeout(resolve, 11_000));
      result = await submit();
    }
    assert.equal(result.status(), 200, "Sign-in request succeeds");
    try {
      await target.waitForURL(origin + "/");
    } catch (error) {
      console.error("Sign-in destination:", target.url());
      console.error(
        "Visible errors:",
        await target.locator('p[role="alert"]').allTextContents(),
      );
      await target.screenshot({
        path: path.join(artifacts, "sign-in-failure.png"),
        fullPage: true,
        animations: "disabled",
      });
      throw error;
    }
  };
  await page.goto(origin);
  await page.waitForURL(/sign-in/);
  await page.screenshot({
    path: path.join(artifacts, "sign-in-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page
    .getByLabel("Email address", { exact: true })
    .fill("web@example.test");
  await page.getByLabel("Password", { exact: true }).fill("incorrect-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator('p[role="alert"]').waitFor();
  await signIn(page, "web@example.test");
  await page.getByRole("heading", { name: "Lists", exact: true }).waitFor();
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("List name").fill("The weekly shop");
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.body).overflow),
    "hidden",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("heading", { name: "Discard changes?" }).waitFor();
  await page.getByRole("button", { name: "Keep editing" }).click();
  assert.equal(
    await page.getByLabel("List name").inputValue(),
    "The weekly shop",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create list", exact: true })
    .click();
  await page.waitForURL(/\/lists\//);
  const listUrl = page.url();
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  await page.getByLabel("Item name").fill("Oat milk");
  await page.getByLabel("Quantity").fill("2 cartons");
  await page.getByLabel("Category").fill("Dairy");
  await page.getByLabel("Product link").fill("ftp://example.com/product");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add item", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByText("Use an HTTP or HTTPS link", { exact: true })
    .waitFor();
  assert.equal(await page.getByLabel("Item name").inputValue(), "Oat milk");
  await page.getByLabel("Product link").fill("");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add item", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Complete Oat milk", exact: true })
    .waitFor();
  await page.getByLabel("Actions for Oat milk", { exact: true }).click();
  await page.getByRole("menuitem", { name: "Edit item", exact: true }).click();
  await page.getByLabel("Notes").fill("Unsweetened");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.getByText("2 cartons · Unsweetened").waitFor();
  // A failed optimistic update restores the previous checkbox state.
  const itemResponse = await page.request.get(
    listUrl.replace("/lists/", "/api/lists/") + "/items",
  );
  const oat = (await itemResponse.json())[0];
  const itemAddress = `${origin}/api/lists/${oat.listId}/items/${oat.id}`;
  await page.route(itemAddress, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: "Could not save this change. Try again." }),
    });
  });
  await page
    .getByRole("button", { name: "Complete Oat milk", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Uncheck Oat milk", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Complete Oat milk", exact: true })
    .waitFor();
  await page
    .getByText("Could not save this change. Try again.", { exact: true })
    .waitFor();
  await page.unroute(itemAddress);

  await page
    .getByRole("button", { name: "Complete Oat milk", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Uncheck Oat milk", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Uncheck Oat milk", exact: true })
    .waitFor({ state: "visible" });
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Uncheck Oat milk"]')?.disabled,
  );
  const itemFilters = page.getByRole("group", {
    name: "Filter items",
    exact: true,
  });
  await itemFilters.getByRole("button", { name: /^To buy/ }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "Uncheck Oat milk", exact: true })
      .count(),
    0,
    "To buy hides completed items",
  );
  await page
    .getByRole("heading", { name: "Everything is checked off.", exact: true })
    .waitFor();
  await itemFilters.getByRole("button", { name: /^Completed/ }).click();
  await page
    .getByRole("button", { name: "Uncheck Oat milk", exact: true })
    .waitFor();
  const completedDisclosure = page.locator(
    'button[aria-controls="completed-items"]',
  );
  await completedDisclosure.click();
  assert.equal(
    await page
      .getByRole("button", { name: "Uncheck Oat milk", exact: true })
      .count(),
    0,
    "Completed section collapses",
  );
  await completedDisclosure.click();
  await itemFilters.getByRole("button", { name: /^All/ }).click();
  await page.screenshot({
    path: path.join(artifacts, "list-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 320, height: 844 });
  const listOptions = page.getByLabel("List options", { exact: true });
  await listOptions.press("Enter");
  await page.waitForFunction(
    () => document.activeElement?.textContent?.trim() === "Archived items",
  );
  await page.keyboard.press("ArrowDown");
  await page.waitForFunction(
    () => document.activeElement?.textContent?.trim() === "Archive completed",
  );
  const menu = page.getByRole("menu");
  await page.screenshot({
    path: path.join(artifacts, "list-options-mobile.png"),
    animations: "disabled",
  });
  const iconPositions = await menu
    .getByRole("menuitem")
    .evaluateAll((items) =>
      items.map(
        (item) => item.querySelector("svg").getBoundingClientRect().left,
      ),
    );
  assert.ok(
    Math.max(...iconPositions) - Math.min(...iconPositions) < 1,
    "List option icons are aligned across actions and links",
  );
  await page.keyboard.press("Enter");
  await page
    .getByText("Completed items moved to the archive.", { exact: true })
    .waitFor();
  await page.getByRole("menu").waitFor({ state: "hidden" });
  assert.equal(
    await listOptions.evaluate((element) => element === document.activeElement),
    true,
    "Closing an action menu returns keyboard focus to its trigger",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await listOptions.click();
  await page
    .getByRole("menuitem", { name: "Archived items", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Restore Oat milk", exact: true })
    .click();
  await page.getByRole("heading", { name: "No archived items." }).waitFor();
  await page.goto(listUrl);
  await page
    .getByRole("button", { name: "Uncheck Oat milk", exact: true })
    .waitFor();

  // Typing the next quick-add draft while a save runs must not lose that draft.
  const createAddress = listUrl.replace("/lists/", "/api/lists/") + "/items";
  await page.route(createAddress, async (route) => {
    if (route.request().method() === "POST")
      await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await page.getByLabel("Quick add item", { exact: true }).fill("Eggs");
  await page.getByLabel("Quick add item", { exact: true }).press("Enter");
  await page.getByRole("button", { name: "Adding…", exact: true }).waitFor();
  await page.getByLabel("Quick add item", { exact: true }).fill("Butter");
  await page
    .getByRole("button", { name: "Complete Eggs", exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel("Quick add item", { exact: true }).inputValue(),
    "Butter",
  );
  await page.unroute(createAddress);
  await page.getByLabel("Quick add item", { exact: true }).press("Enter");
  await page
    .getByRole("button", { name: "Complete Butter", exact: true })
    .waitFor();
  await page.getByLabel("List options", { exact: true }).click();
  await page.keyboard.press("Escape");
  assert.equal(
    await page
      .getByLabel("List options", { exact: true })
      .getAttribute("aria-expanded"),
    "false",
  );
  await page.getByRole("link", { name: "Share", exact: true }).click();
  await page
    .getByRole("button", { name: "Create invite link", exact: true })
    .click();
  const invitation = await page
    .getByLabel("Invite link", { exact: true })
    .inputValue();
  const friendContext = await browser.newContext();
  const friend = await friendContext.newPage();
  await friend.goto(invitation);
  await friend.waitForURL(/sign-in/);
  await friend
    .getByLabel("Email address", { exact: true })
    .fill("friend@example.test");
  await friend
    .getByLabel("Password", { exact: true })
    .fill("test-password-for-isolated-db");
  await friend.getByRole("button", { name: "Sign in", exact: true }).click();
  await friend.getByRole("button", { name: "Join list", exact: true }).click();
  await friend.waitForURL(listUrl);
  await friend.getByRole("button", { name: "Add item", exact: true }).click();
  await friend.getByLabel("Item name").fill("Fresh bread");
  await friend
    .getByRole("dialog")
    .getByRole("button", { name: "Add item", exact: true })
    .click();
  await page.goto(listUrl);
  await page
    .getByRole("button", { name: "Complete Fresh bread", exact: true })
    .waitFor();
  await friend
    .getByRole("button", { name: "Complete Fresh bread", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Uncheck Fresh bread", exact: true })
    .waitFor({ timeout: 10_000 });
  await page.reload();
  await page
    .getByRole("heading", { name: "The weekly shop", exact: true })
    .waitFor();
  await page.screenshot({
    path: path.join(artifacts, "list-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: path.join(artifacts, "list-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
    "Mobile layout must not overflow",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });

  // Maximum-length content must fit small screens without hiding the full title.
  const longName = "A".repeat(100);
  const longItem = "ExtraLongProductName".repeat(8);
  const edgeListResponse = await page.request.post(origin + "/api/lists", {
    data: { name: longName, icon: "basket.fill" },
  });
  assert.equal(edgeListResponse.status(), 201);
  const edgeList = await edgeListResponse.json();
  await page.request.post(`${origin}/api/lists/${edgeList.id}/items`, {
    data: {
      name: longItem,
      category: "VeryLongCategory".repeat(5),
      description: "Notes with all the details for the person shopping",
      quantity: "2 large cartons",
    },
  });
  await page.goto(`${origin}/lists/${edgeList.id}`);
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    const complete = page.getByRole("button", {
      name: `Complete ${longItem}`,
      exact: true,
    });
    await complete.waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      `No overflow at ${width}px`,
    );
    const target = await complete.boundingBox();
    assert.ok(target.width >= 44 && target.height >= 44);
    await page.screenshot({
      path: path.join(artifacts, `long-list-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });
  }
  await page.setViewportSize({ width: 320, height: 740 });
  const headingTop = await page
    .getByRole("heading", { name: longName, exact: true })
    .evaluate((element) => element.getBoundingClientRect().top);
  await page
    .getByRole("button", { name: "Open navigation", exact: true })
    .click();
  await page.getByRole("dialog", { name: "Navigation", exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.body).overflow),
    "hidden",
  );
  assert.equal(
    await page
      .locator("main h1")
      .evaluate((element) => element.getBoundingClientRect().top),
    headingTop,
  );
  await page.screenshot({
    path: path.join(artifacts, "navigation-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(
    await page
      .getByRole("button", { name: "Open navigation", exact: true })
      .evaluate((element) => element === document.activeElement),
    true,
  );
  await page.getByRole("button", { name: "Add item", exact: true }).click();
  assert.equal(
    await page
      .getByLabel("Item name", { exact: true })
      .evaluate((element) => element === document.activeElement),
    true,
    "Opening a form focuses its first field",
  );
  await page.getByLabel("Item name", { exact: true }).fill("Mobile draft");
  await page
    .getByLabel("Product link", { exact: true })
    .fill("ftp://example.com/product");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add item", exact: true })
    .click();
  await page.getByText("Use an HTTP or HTTPS link", { exact: true }).waitFor();
  assert.equal(
    await page
      .getByRole("dialog")
      .evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth),
    true,
    "Mobile dialog fits its viewport",
  );
  const dialogBox = await page.getByRole("dialog").boundingBox();
  const saveBox = await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add item", exact: true })
    .boundingBox();
  const errorBox = await page
    .getByText("Use an HTTP or HTTPS link", { exact: true })
    .boundingBox();
  assert.ok(
    saveBox.y + saveBox.height <= dialogBox.y + dialogBox.height,
    "Save action is fully visible on mobile",
  );
  assert.ok(
    errorBox.y + errorBox.height <= saveBox.y,
    "Validation feedback is visible above the action bar",
  );
  await page.screenshot({
    path: path.join(artifacts, "item-form-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  const newestList = await page.request.post(origin + "/api/lists", {
    data: { name: "Weekend market", icon: "basket.fill" },
  });
  assert.equal(newestList.status(), 201);
  await page.goto(origin);
  const sortLists = page.getByRole("combobox", { name: "Sort lists" });
  const firstList = page
    .getByRole("main")
    .getByRole("heading", { level: 2 })
    .first();
  assert.equal(await firstList.textContent(), "Weekend market");
  await sortLists.press("Enter");
  const options = page.getByRole("listbox");
  await options.getByRole("option", { name: "Default order" }).waitFor();
  await page.waitForFunction(
    () => document.activeElement?.textContent === "Default order",
  );
  await page.keyboard.press("End");
  await page.waitForFunction(
    () => document.activeElement?.textContent === "Name: A–Z",
  );
  await page.keyboard.press("Enter");
  await options.waitFor({ state: "hidden" });
  await firstList.filter({ hasText: longName }).waitFor();
  assert.equal(
    await sortLists.evaluate((element) => element === document.activeElement),
    true,
  );
  await sortLists.click();
  await options.getByRole("option", { name: "Default order" }).click();
  await options.waitFor({ state: "hidden" });
  await firstList.filter({ hasText: "Weekend market" }).waitFor();
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByRole("dialog").evaluate(async (dialog) => {
    await Promise.all(
      dialog
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished.catch(() => {})),
    );
  });
  const icons = await page
    .getByRole("dialog")
    .getByRole("button", { pressed: false })
    .all();
  for (const icon of icons) {
    const box = await icon.boundingBox();
    assert.ok(
      box.width >= 44 && box.height >= 44,
      "Icon targets must be at least 44px",
    );
  }
  await page.screenshot({
    path: path.join(artifacts, "list-form-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 1000 });
  const recovery = await context.newPage();
  await recovery.route(origin + "/api/lists", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "The shopping server is unavailable." }),
    }),
  );
  await recovery.goto(origin);
  await recovery
    .locator("main")
    .getByText("The shopping server is unavailable.", { exact: true })
    .waitFor();
  assert.equal(
    await recovery.getByRole("heading", { name: "No lists yet." }).count(),
    0,
  );
  await recovery.unroute(origin + "/api/lists");
  await recovery
    .locator("main")
    .getByRole("button", { name: "Try again", exact: true })
    .click();
  await recovery
    .getByRole("link", { name: /The weekly shop.*Created by you/ })
    .waitFor();
  await recovery.close();
  await page.goto(`${origin}/account`);
  await page.getByRole("button", { name: "New token", exact: true }).click();
  await page.getByLabel("Token name", { exact: true }).fill("Browser test");
  await page.getByRole("button", { name: "Create token", exact: true }).click();
  assert.match(
    await page.getByLabel("New API token", { exact: true }).inputValue(),
    /^shoppy_/,
  );

  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("Clipboard denied");
        },
      },
    }),
  );
  await page.getByRole("button", { name: "Copy token", exact: true }).click();
  await page.getByText(/Couldn’t copy automatically/).waitFor();
  const selection = await page
    .getByLabel("New API token", { exact: true })
    .evaluate((input) => ({
      start: input.selectionStart,
      end: input.selectionEnd,
      length: input.value.length,
    }));
  assert.equal(selection.start, 0);
  assert.equal(selection.end, selection.length);
  await page.getByLabel("Close dialog", { exact: true }).click();
  await page
    .getByRole("button", { name: "Revoke Browser test", exact: true })
    .click();
  await page.getByRole("button", { name: "Revoke token", exact: true }).click();
  await page
    .getByRole("button", { name: "Revoke Browser test", exact: true })
    .waitFor({ state: "hidden" });

  await page
    .getByRole("button", { name: "Change password", exact: true })
    .click();
  await page
    .getByLabel("Current password", { exact: true })
    .fill("test-password-for-isolated-db");
  await page
    .getByLabel("New password", { exact: true })
    .fill("new-password-for-isolated-db");
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("does-not-match");
  await page
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await page
    .getByText("The new passwords don’t match.", { exact: true })
    .waitFor();
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("new-password-for-isolated-db");
  await page
    .getByRole("button", { name: "Show new password", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("New password", { exact: true }).getAttribute("type"),
    "text",
  );
  await page
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await page
    .getByText("Password updated. Your other devices have been signed out.", {
      exact: true,
    })
    .waitFor();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();

  await page.waitForURL(/sign-in/);
  await page
    .getByRole("button", { name: "Forgot password?", exact: true })
    .click();
  await page.getByText(/Contact your Shoppy server administrator/).waitFor();
  await signIn(page, "web@example.test", "new-password-for-isolated-db");
  assert.deepEqual(errors, [], "No browser runtime errors");
  console.log(
    "PASS: core shopping/collaboration flows; 320–1440px layouts and touch targets; dirty forms, keyboard menus/navigation, readable validation, optimistic rollback, quick-add drafts, failed-load recovery, clipboard fallback, and private password changes.",
  );
  console.log(`Screenshots: ${artifacts}`);
} catch (error) {
  console.error(logs.slice(-6000));
  throw error;
} finally {
  await browser?.close();
  api.kill("SIGTERM");
  next.kill("SIGTERM");
  await rm(directory, { recursive: true, force: true });
}
