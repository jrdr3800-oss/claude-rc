// Builds Oshi 6.7.0 from Oshi 6.6.0: node build-6.7.mjs "<in>" "<out>"
// Only the page changes (look67.css / look67.js and its rounded font). Her brain, orders, alerts, tail and cash-out stay the same, letter for letter.
// /?look=old is still the 6.3.1 page, and the crew app and Arena 2 still get the page their charts were built on.
import fs from "fs"; const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 90)); s = s.split(a).join(b); };
const line = (start, f) => { const i = s.indexOf(start); if (i < 0 || s.indexOf(start, i + 1) >= 0) throw new Error("line: " + start); const j = s.indexOf("\n", i); s = s.slice(0, i) + f(s.slice(i, j)) + s.slice(j); };
const rd = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8").trim(), b64 = (f) => fs.readFileSync(new URL("font/" + f, import.meta.url)).toString("base64");
rep('const BUILD = "6.6.0";', 'const BUILD = "6.7.0";');
const pre = (f) => '<link rel="preload" href="/' + f + '" as="font" type="font/woff2" crossorigin>';
const block = pre("sea5.woff2") + pre("sea6.woff2") + '<style id="look64">' + rd("look67.css").replace(/html\.l64 /g, "html.l64:not(#_#_#_) ") + "</style><script>" + rd("look67.js").replace("/*READ*/", () => rd("../crew/read.js.txt") + rd("../crew/gap.js.txt")).replace(/<\//g, "<\\/") + "</script>";
line("const LOOK64 = ", () => "const LOOK64 = " + JSON.stringify(block) + ";   // 6.7: the water line, one layer on top of the page");
// the rest of the page in sea colours: dark turns into white and pale sky, light letters into navy, green = up, red = down, yellow and blue = sea blue
line("function lk64(", () => "function lk64(r, g, b) { const [h, s, l] = lkHsl(r, g, b); if (s < 0.5 || l < 0.2 || l > 0.9) { const p = [[0, 1], [0.1, 0.98], [0.25, 0.94], [0.4, 0.84], [0.55, 0.46], [0.75, 0.38], [0.88, 0.17], [1, 0.14]]; let i = 1; while (p[i][0] < l) i++; const [a, x] = p[i - 1], [c, y] = p[i]; return lkRgb(l < 0.45 ? 204 : 217, l < 0.45 ? 0.6 : l < 0.8 ? 0.26 : 0.66, x + (y - x) * (l - a) / (c - a)); } if (h >= 310 || h < 15) return lkRgb(6, 0.75, 0.47); if (h < 70) return lkRgb(206, 0.88, 0.37); if (h < 182) return lkRgb(161, 0.85, 0.265); return lkRgb(206, 0.88, 0.37); }");
line("// Patrick Hand, (c)", () => "// Fredoka, (c) 2016 The Fredoka Project Authors (https://github.com/hafontia/Fredoka-One), SIL Open Font License 1.1 (https://openfontlicense.org). Digits made the same width");
line("const FONT65 = ", () => 'const FONT65 = { "/sea5.woff2": "' + b64("sea5.woff2") + '", "/sea6.woff2": "' + b64("sea6.woff2") + '" };');
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
