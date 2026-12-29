// Builds Oshi 6.5.0 from Oshi 6.4.0: node build-6.5.mjs "<in>" "<out>"
// Only the page changes (look65.css / look65.js and its font). Her brain, orders, alerts, tail and cash-out are 6.4.0's, letter for letter.
// /?look=old is still the 6.3.1 page, and the crew app and Arena 2 still get the page their charts were built on.
import fs from "fs"; const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 90)); s = s.split(a).join(b); };
const line = (start, f) => { const i = s.indexOf(start); if (i < 0 || s.indexOf(start, i + 1) >= 0) throw new Error("line: " + start); const j = s.indexOf("\n", i); s = s.slice(0, i) + f(s.slice(i, j)) + s.slice(j); };
const rd = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8").trim(), b64 = (f) => fs.readFileSync(new URL("font/" + f, import.meta.url)).toString("base64");
rep('const BUILD = "6.4.0";', 'const BUILD = "6.5.0";');
const block = '<link rel="preload" href="/b612b.woff2" as="font" type="font/woff2" crossorigin><style id="look64">' + rd("look65.css").replace(/html\.l64 /g, "html.l64:not(#_#_#_) ") + "</style><script>" + rd("look65.js").replace("/*READ*/", () => rd("../crew/read.js.txt") + rd("../crew/gap.js.txt")).replace(/<\//g, "<\\/") + "</script>";
line("const LOOK64 = ", () => "const LOOK64 = " + JSON.stringify(block) + ";   // 6.5: the cockpit look, one layer on top of the page");
// the page draws its own candles now, so the chart library's are see-through
line("const SWAP64 = ", (l) => { const a = '\\"#18b893\\"', b = '\\"#ef4d5a\\"'; if (l.split(a).length !== 2 || l.split(b).length !== 2) throw new Error("glow colours"); return l.replace(a, '\\"rgba(0,0,0,0)\\"').replace(b, '\\"rgba(0,0,0,0)\\"'); });
// 6.5 colours for the rest of the page: greys turn into dark green glass, green = up, red = down, yellow = target and warnings
line("function lk64(", () => "function lk64(r, g, b) { const [h, s, l] = lkHsl(r, g, b); if (s < 0.5 || l < 0.2 || l > 0.9) return lkRgb(158, l < 0.25 ? 0.5 : l > 0.85 ? Math.min(s, 0.5) : 0.2, l < 0.03 ? 0.047 : l < 0.25 ? Math.max(0.047, l * 0.95) : l); if (h >= 310 || h < 15) return lkRgb(0, 1, Math.max(0.68, Math.min(0.75, l))); if (h < 70) return lkRgb(45, 1, Math.max(0.6, Math.min(0.68, l))); if (h < 182) return lkRgb(156, 1, Math.max(0.6, Math.min(0.71, l))); return lkRgb(156, 0.25, Math.max(0.6, Math.min(0.82, l))); }");
rep('      if (url.pathname === "/manifest.webmanifest")', `      if (FONT65[url.pathname]) return new Response(Uint8Array.from(atob(FONT65[url.pathname]), (c) => c.charCodeAt(0)), { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" } });
      if (url.pathname === "/manifest.webmanifest")`);
rep('const LOOK64 = ', '// B612, (c) 2012 The B612 Project Authors (https://github.com/polarsys/b612), SIL Open Font License 1.1 (https://openfontlicense.org)\nconst FONT65 = { "/b612.woff2": "' + b64("b612.woff2") + '", "/b612b.woff2": "' + b64("b612b.woff2") + '", "/b612m.woff2": "' + b64("b612m.woff2") + '" };\nconst LOOK64 = ');
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
