// Browser test for the /app page: node pgapp.mjs <worker.js> <db.json> <shots dir>
import { createRequire } from "module"; import { spawn } from "child_process";
const { chromium, devices } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [, , FILE, DB, OUT] = process.argv, PORT = 8795, B = "http://localhost:" + PORT;
const bot = spawn("node", [new URL("./serve.mjs", import.meta.url).pathname, FILE, DB, String(PORT)]); await new Promise((r) => bot.stdout.on("data", r));
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "  ok  " : "  FAIL ") + m); };
const b = await chromium.launch();
try {
  const ctx = await b.newContext({ ...devices["iPhone 15 Pro"] }), pg = await ctx.newPage(), errs = [];
  pg.on("pageerror", (e) => errs.push(String(e))); pg.on("console", (m) => { if (m.type() === "error" && !/401|429/.test(m.text())) errs.push(m.text()); });
  await pg.goto(B + "/app"); await pg.waitForTimeout(800);
  ok(await pg.getByLabel("PIN").count() === 1, "unpaired phone sees the PIN screen");
  await pg.getByLabel("PIN").fill("000000"); await pg.getByRole("button", { name: "Pair" }).click(); await pg.waitForTimeout(800);
  ok(await pg.getByText("Wrong PIN.").count() === 1, "wrong PIN refused with a clear message");
  await pg.getByLabel("PIN").fill("482913"); await pg.getByRole("button", { name: "Pair" }).click(); await pg.waitForTimeout(3500);
  ok(await pg.getByText("Live", { exact: true }).count() === 1, "right PIN → Markets, Live");
  ok(await pg.locator("#retry").evaluate((e) => getComputedStyle(e).color) === "rgb(34, 197, 139)", "Live pill is green");
  ok(await pg.locator("[data-coin]").count() === 4, "4 coin cards");
  ok(await pg.locator("text=/^\\$[\\d,]+\\.\\d+$/").count() >= 4, "live prices shown");
  if (OUT) await pg.screenshot({ path: OUT + "/app-markets.png" });
  const fps = await pg.evaluate(() => new Promise((r) => { let n = 0; const s = performance.now(); const f = () => { n++; performance.now() - s < 3000 ? requestAnimationFrame(f) : r(n / 3); }; requestAnimationFrame(f); }));
  ok(fps > 55, "smooth while live-updating (" + fps.toFixed(1) + " fps)");
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "nothing wider than the screen");
  // a tap right when the 1-second refresh happens still works
  let hits = 0; for (let i = 0; i < 5; i++) { await pg.locator("[data-coin=ETH]").click(); await pg.waitForTimeout(300); if ((await pg.evaluate(() => location.hash)) === "#coin-eth") hits++; await pg.evaluate(() => (location.hash = "#markets")); await pg.waitForTimeout(150 + i * 170); }
  ok(hits === 5, "every tap on a coin opens it (" + hits + "/5)");
  await pg.locator("[data-coin=ETH]").click(); await pg.waitForTimeout(2500);
  ok(await pg.locator("svg[aria-label='Price chart'] path").count() >= 2, "coin chart drawn");
  ok(await pg.locator("svg text", { hasText: "TARGET" }).count() === 1, "target line on the chart");
  if (OUT) await pg.screenshot({ path: OUT + "/app-coin.png" });
  await pg.locator("[data-tf='900']").click(); await pg.waitForTimeout(2000); ok(await pg.locator("[data-tf='900'].on").count() === 1 && await pg.locator("svg[aria-label='Price chart']").count() === 1, "15m chart switch");
  await pg.getByRole("button", { name: "‹ Markets" }).click(); await pg.waitForTimeout(500); ok((await pg.evaluate(() => location.hash)) === "#markets", "back to Markets");
  await pg.getByRole("link", { name: /Trades/ }).click(); await pg.waitForTimeout(2000);
  const nT = await pg.locator(".card b.n").count(); ok(nT >= 40, "trade history loaded (" + nT + ")");
  await pg.getByRole("button", { name: "Load older" }).click(); await pg.waitForTimeout(1500); ok(await pg.locator(".card b.n").count() > nT, "load older adds more");
  if (OUT) await pg.screenshot({ path: OUT + "/app-trades.png" });
  await pg.locator("[data-mode=real]").click(); await pg.waitForTimeout(1500); ok(await pg.getByText("No real-money trades.").count() + await pg.locator(".card b.n").count() > 0, "real tab answers");
  await pg.getByRole("link", { name: /Stats/ }).click(); await pg.waitForTimeout(2000);
  ok(await pg.getByText("Paper, all time").count() === 1 && await pg.getByText("By coin").count() === 1, "stats shown");
  ok(await pg.getByText(/potentially fillable/).count() === 1, "honest note uses the agreed wording");
  if (OUT) await pg.screenshot({ path: OUT + "/app-stats.png", fullPage: true });
  await pg.getByRole("link", { name: /Bot/ }).click(); await pg.waitForTimeout(800); ok(await pg.getByText("RUNNING").count() === 1, "bot tab: engine running");
  if (OUT) await pg.screenshot({ path: OUT + "/app-bot.png" });
  // outage + recovery
  await pg.getByRole("link", { name: /Markets/ }).click(); await pg.route(B + "/api/**", (r) => r.abort()); await pg.waitForTimeout(9000);
  ok(await pg.getByText(/Offline|Reconnecting/).count() >= 1 && await pg.getByText("Can't reach the bot. Check your connection.").count() === 1, "outage shown honestly");
  await pg.unroute(B + "/api/**"); await pg.waitForTimeout(32000); ok(await pg.getByText("Live", { exact: true }).count() === 1, "recovers to Live by itself");
  await pg.reload(); await pg.waitForTimeout(2500); ok(await pg.getByText("Live", { exact: true }).count() === 1, "still paired after reopening");
  await pg.getByRole("link", { name: /Bot/ }).click(); await pg.getByRole("button", { name: "Unpair this phone" }).click(); await pg.waitForTimeout(500);
  ok(await pg.getByLabel("PIN").count() === 1, "unpair returns to the PIN screen");
  ok(errs.filter((e) => !/ERR_FAILED/.test(e)).length === 0, "no page errors apart from the outage test " + JSON.stringify(errs.slice(0, 3)));
  // a phone that unlocked the main page already: no second PIN
  const c2 = await b.newContext({ ...devices["iPhone 15 Pro"] }), p2 = await c2.newPage();
  const tk = await (await fetch(B + "/api/v1/pair", { method: "POST", body: JSON.stringify({ pin: "482913" }) })).json();
  await p2.goto(B + "/"); await p2.evaluate((t) => localStorage.setItem("oshi.tailtok", t), tk.token); await p2.goto(B + "/app"); await p2.waitForTimeout(3000);
  ok(await p2.getByText("Live", { exact: true }).count() === 1, "main-page unlock key reused: no second PIN");
  await p2.evaluate(() => localStorage.setItem("oshi.tailtok", "f".repeat(48))); await p2.evaluate(() => localStorage.removeItem("oshi.app.tok")); await p2.reload(); await p2.waitForTimeout(2500);
  ok(await p2.getByLabel("PIN").count() === 1, "a dead main-page key falls back to the PIN screen (no loop)");
  await p2.reload(); await p2.waitForTimeout(1500); ok(await p2.getByLabel("PIN").count() === 1, "…and stays there after reload");
  const sm = await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }), p3 = await sm.newPage();
  await p3.goto(B + "/"); await p3.evaluate((t) => localStorage.setItem("oshi.app.tok", t), tk.token); await p3.goto(B + "/app#stats"); await p3.waitForTimeout(2500);
  ok(await p3.evaluate(() => document.documentElement.scrollWidth <= 361), "small 360px phone: nothing cut off");
  const r = await fetch(B + "/"); ok(r.status === 200 && (await r.text()).includes("<!DOCTYPE html>"), "main Oshi page still served");
} finally { await b.close(); bot.kill(); }
console.log(fail ? "FAILED " + fail + " / " + (pass + fail) : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
