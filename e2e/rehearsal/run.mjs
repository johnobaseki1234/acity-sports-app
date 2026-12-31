// Run from the repository root with node e2e/rehearsal/run.mjs.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "@playwright/test";

const bundle = await build({
  entryPoints: ["e2e/rehearsal/fixture.jsx"],
  bundle: true, write: false, jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{
    name: "isolated-matchday",
    setup(builder) {
      builder.onResolve({ filter: /^(next\/navigation|@\/lib\/supabase\/client)$/ },
        ({ path }) => ({ path, namespace: "demo" }));
      builder.onLoad({ filter: /.*/, namespace: "demo" }, () => ({
        contents: "export const createClient=()=>window.db; export const useRouter=()=>({});",
      }));
    },
  }],
});
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const origin = "http://127.0.0.1:34758";
  await context.routeWebSocket(/.*/, () => {});
  await context.route("**/*", route => {
    if (route.request().url().startsWith(origin + "/?game=") && route.request().isNavigationRequest()) {
      return route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' });
    }
    return route.abort();
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const click = name => button(name).click();
  const wait = text => page.getByText(text).first().waitFor();
  const settle = async pending => page.waitForFunction(n => {
    const e = window.demo?.engine;
    return e && !e.saving && !e.isFlushing && e.queueSize === n;
  }, pending);
  async function open(game, pending = 0) {
    await page.goto(origin + "/?game=" + game);
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await settle(pending);
  }
  async function online(value) {
    await context.setOffline(!value);
    await page.waitForFunction(v => window.demo.engine.isOnline === v, value);
  }
  const accepted = async () => {
    await click("Take over scoring");
    await wait("Shift started");
  };

  await open("1");
  await online(false);
  await click("Score");
  await settle(1);
  await click("Hand over");
  await wait("Reconnect before handing over");
  assert.ok(await button("Check again").isDisabled());
  await open("1", 1);
  assert.equal(await page.evaluate(() => window.demo.engine.orderedEvents.length), 1);
  await online(true);
  await settle(0);
  await click("Hand over");
  await wait("Take over scoring");
  await page.evaluate(() => { window.demo.saved.home_score = 2; });
  await click("Take over scoring");
  await wait("saved score differs");
  await page.evaluate(() => { window.demo.saved.home_score = 1; });
  await click("Check again");
  await accepted();
  assert.equal(await page.evaluate(() => window.demo.rows.length), 1);
  await click("Score");
  await settle(0);
  assert.deepEqual(await page.evaluate(() => [window.demo.rows.length, window.demo.engine.match.home_score]), [2, 2]);
  console.log("Football: offline, reload, replay, mismatch and scorer change passed");

  await page.setViewportSize({ width: 1024, height: 768 });
  await open("2&role=home");
  await page.evaluate(() => { window.demo.lost = true; });
  await click("Score");
  await settle(1);
  await click("Hand over");
  await wait("Sync or review pending");
  await click("Cancel handover");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await settle(0);
  await click("Hand over");
  await wait("Home scorer");
  await accepted();
  assert.deepEqual(await page.evaluate(() => [window.demo.rows.length, window.demo.engine.match.home_score,
    window.demo.engine.canScoreAway]), [1, 3, false]);
  console.log("Basketball: lost reply, review, single credit and retained role passed");

  await open("3");
  await online(false);
  await click("Score");
  await settle(1);
  await page.evaluate(() => { window.demo.closed = true; });
  await online(true);
  await page.waitForFunction(() => window.demo.engine.syncAlert);
  await settle(1);
  assert.equal(await page.evaluate(() => window.demo.rows.length), 0);
  await open("4&break=1");
  await page.evaluate(() => { window.demo.unavailable = true; });
  await click("Hand over");
  await wait("Unable to confirm");
  await page.evaluate(() => { window.demo.unavailable = false; });
  await click("Check again");
  await accepted();
  assert.equal(await page.evaluate(() => window.demo.rows.length), 0);
  console.log("Closed period retained, separate match and halftime retry passed");

  await open("5");
  await click("Hand over");
  await wait("Take over scoring");
  await page.evaluate(() => { window.demo.interrupt = true; });
  await click("Take over scoring");
  await page.waitForFunction(() => !document.querySelector("dialog").open ||
    document.querySelector("dialog [role=status]").textContent.includes("Unsynced"));
  assert.ok(await page.getByRole("dialog").isVisible(), "A pending event appeared during acceptance");
  assert.equal(await page.evaluate(async () => (await window.demo.pending()).length), 1);
  await click("Check again");
  await wait("Unsynced events remain");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => window.demo.rows.length === 1);
  await settle(0);
  await click("Check again");
  await accepted();
  console.log("Pending entry during handover correctly blocked acceptance");
} finally {
  await browser.close();
}
