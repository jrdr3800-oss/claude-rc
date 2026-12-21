// 6.1.2 look check: node tlook.mjs <worker.js>. Only colours may differ between the two looks.
import fs from "fs";
const TMP = new URL("./_tlook_mod.mjs", import.meta.url); fs.writeFileSync(TMP, fs.readFileSync(process.argv[2], "utf8"));
const W = (await import(TMP.href)).default; fs.unlinkSync(TMP);
const env = { OSHI: { async get() { return null; }, async put() {} } }, get = async (q) => (await W.fetch(new Request("http://x/" + q), env, { waitUntil() {} })).text();
const a = await get("?look=classic"), b = await get(""), b2 = await get("");
const strip = (t) => t.replace(/#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?(?![0-9a-zA-Z_-])/g, "#C").replace(/rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*/g, "rgb(C");
let f = 0; const ok = (c, m) => { console.log((c ? "  ok  " : "  FAIL ") + m); if (!c) f++; };
ok(a !== b, "new look differs from classic");
ok(strip(a) === strip(b), "only colour values changed (same length " + a.length + " vs " + b.length + ", everything else identical)");
ok(b === b2, "same page every time (cached once)");
ok(!/#22d3ee|#2de0cf|#8b3dff/i.test(b), "old cyan/teal/purple gone");
ok(/#ff2a4d/i.test(b) || /#ff2d55/i.test(b), "red (losses) kept");
console.log(f ? "FAILED " + f : "ALL PASS 5"); process.exit(f ? 1 : 0);
