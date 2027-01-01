// Builds Oshi 7.0 from Oshi 6.8.1: node oshi7/build.mjs "Oshi 6.8.1.js" "Oshi 7.0.js"
// Adds: the new app (Home, Kalshi, Polymarket, Scanner, Analytics), the Polymarket paper engine and the scanner. Which Kalshi calls she makes, when she buys and when she sells does not change.
import fs from "fs"; import path from "path"; import { execFileSync } from "child_process"; import { fileURLToPath } from "url";
const [, , IN, OUT] = process.argv, D = path.dirname(fileURLToPath(import.meta.url)), F = (f) => fs.readFileSync(path.join(D, f), "utf8"); let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 110)); s = s.split(a).join(b); };
rep('const BUILD = "6.8.1";', 'const BUILD = "7.0.0";');

// ---------- 1. the Polymarket engine, in the quiet part after each of her looks ----------
rep("export default {\n  async fetch(req, env, ctx) {", F("engine.js").trimEnd() + "\n\nexport default {\n  async fetch(req, env, ctx) {");
rep("  SR = 0; crewTell(env, \"hello\");\n", "  SR = 0; crewTell(env, \"hello\"); pm7Load(env).catch(() => {});   // 7.0: never waited for\n");
rep("    if (await cPass(env, d, B)) changed = true;\n", "    if (await cPass(env, d, B)) changed = true;\n    try { pm7Kick(env, d, t0 + (k + 1) * FAST_STEP); } catch (e) {}   // 7.0: Polymarket, paper only, while she rests\n");
rep("  await crewDone();\n  return { ok: true, changed,", "  await crewDone();\n  try { await pm7End(env); } catch (e) {}   // 7.0\n  return { ok: true, changed,");

// ---------- 2. every new call remembers which version made it ----------
rep("closeAt, ts: now, seen: 1, tier, maxp: entryMax(ps, tier),", "closeAt, ts: now, seen: 1, v: BUILD, tier, maxp: entryMax(ps, tier),");
rep("const histRow = (t) => ({ coin: t.coin,", "const histRow = (t) => ({ v: t.v, coin: t.coin,");

// ---------- 3. what the app reads ----------
rep('      if (url.pathname === "/api/db") return await dbHandler(env);\n', '      if (url.pathname === "/api/db") return await dbHandler(env);\n      if (url.pathname === "/api/poly") return await pm7Handler(req, url, env);   // 7.0\n      if (url.pathname === "/api/k7") { const c = (url.searchParams.get("coin") || "BTC").toUpperCase(); if (!PAIR[c]) return json({ error: "unknown coin" }, 400); try { const x = await k7Now(c); return x ? json(x) : json({ error: "no live price" }, 503); } catch (e) { return json({ error: String(e) }, 502); } }   // 7.0\n');

// ---------- 4. the app. The small formulas in it are cut out of the bot itself, so the phone and the cloud can't disagree ----------
const cut = (a, z) => { const i = s.indexOf(a), j = s.indexOf(z, i + a.length); if (i < 0 || j < 0 || s.split(a).length !== 2) throw new Error("cut: " + a); return s.slice(i, j + z.length); }, line = (a) => cut("\n" + a, "\n").trim().replace(/\s+\/\/ .*$/, "");
const fn = (a) => cut("\n" + a, "\n}\n").trim();
const shared = [...["const SELL = ", "const P68 = ", "const FK68 = ", "const C_FLOOR = ", "const C_CFG = ", "const cdf = ", "const CLASSIC_FLOW = ", "const tierOf = ", "const LG68 = ", "const MIX68 = ", "const RO68 = ", "const HO68 = ", "const NEED68 = ", "const PM7 = ", "const PM7C = ", "const r47 = ".replace("const r47", "const r27"), "const pm7Slug = ", "const pm7Fee = ", "const pm7Cost = "].map(line), cut("\nconst TIER = ", "maxSame: 2 } };").trim(), fn("function flowOf("), fn("function cModel(")].join("\n");
const safe = (x) => x.replace(/<\/script/gi, "<\\/script"), min = (x) => x.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("// ")).join("\n");
const js = min(F("app1.js").replace("/*SHARED*/", () => shared) + "\n" + F("lines.js") + "\n" + F("app2.js") + "\n" + F("app3.js") + "\n" + F("app4.js")), page = F("app.html").replace("/*CSS*/", () => F("app.css").trim()).replace("<script>/*JS*/", () => "<script>window.OSHI_BUILD=\"7.0.0\";\n" + safe(js));
fs.writeFileSync("/tmp/oshi7-app.mjs", js); execFileSync(process.execPath, ["--check", "/tmp/oshi7-app.mjs"]);
rep("let PAGE_64 = \"\", PAGE_MOB = null;", "let PAGE_64 = \"\", PAGE_MOB = null;\nconst APP70 = " + JSON.stringify(page) + ";   // 7.0: the app. Its parts are in the repo, folder oshi7\nconst BACK70 = " + JSON.stringify(F("back.html").trim()) + ";\nconst PAGE_70 = APP70.replace(\"<!--TAP-->\", () => TAP671);");
rep("      if (!old && !PAGE_64) PAGE_64 = page64();\n      return new Response(classic ? PAGE : old ? PAGE_MOB : PAGE_64, {", "      const full = url.searchParams.get(\"look\") === \"full\";   // 7.0: the app is the front page. The whole older page is one tap away in Settings\n      if (full && !PAGE_64) PAGE_64 = page64().replace(/<body[^>]*>/, (b) => b + BACK70);\n      return new Response(classic ? PAGE : old ? PAGE_MOB : full ? PAGE_64 : PAGE_70, {");
rep('background_color: "#061226", theme_color: "#061226",', 'background_color: "#0a0810", theme_color: "#0a0810",');
fs.writeFileSync(OUT, s); const t = "/tmp/oshi7-check.mjs"; fs.writeFileSync(t, s); execFileSync(process.execPath, ["--check", t]); fs.unlinkSync(t);
console.log("built", OUT, (s.length / 1e3).toFixed(0) + "k letters, app page", (page.length / 1e3).toFixed(0) + "k");
