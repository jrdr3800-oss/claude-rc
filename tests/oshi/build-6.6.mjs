// Builds Oshi 6.6.0 from Oshi 6.5.0: node build-6.6.mjs "<in>" "<out>"
// Only the page changes (look66.css / look66.js and its handwriting font). Her brain, orders, alerts, tail and cash-out stay the same, letter for letter.
// /?look=old is still the 6.3.1 page, and the crew app and Arena 2 still get the page their charts were built on.
import fs from "fs"; const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 90)); s = s.split(a).join(b); };
const line = (start, f) => { const i = s.indexOf(start); if (i < 0 || s.indexOf(start, i + 1) >= 0) throw new Error("line: " + start); const j = s.indexOf("\n", i); s = s.slice(0, i) + f(s.slice(i, j)) + s.slice(j); };
const rd = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8").trim(), b64 = (f) => fs.readFileSync(new URL("font/" + f, import.meta.url)).toString("base64");
rep('const BUILD = "6.5.0";', 'const BUILD = "6.6.0";');
const block = '<link rel="preload" href="/hand.woff2" as="font" type="font/woff2" crossorigin><style id="look64">' + rd("look66.css").replace(/html\.l64 /g, "html.l64:not(#_#_#_) ") + "</style><script>" + rd("look66.js").replace("/*READ*/", () => rd("../crew/read.js.txt") + rd("../crew/gap.js.txt")).replace(/<\//g, "<\\/") + "</script>";
line("const LOOK64 = ", () => "const LOOK64 = " + JSON.stringify(block) + ";   // 6.6: the whiteboard look, one layer on top of the page");
// scrolled back to look at old candles? It stays there until you come back, like TradingView (it used to jump back by itself after 20 seconds)
line("const SWAP64 = ", (l) => { const a = '"idle&&(sp>(window.__ro64||7)+1||sp<-1)"'; if (l.split(a).length !== 2) throw new Error("snap back"); return l.replace(a, '"false"'); });
// the rest of the page in whiteboard colours: dark turns into paper, light letters into ink, green = up, red = down, yellow and blue = marker blue
line("function lk64(", () => "function lk64(r, g, b) { const [h, s, l] = lkHsl(r, g, b); if (s < 0.5 || l < 0.2 || l > 0.9) { const p = [[0, 0.988], [0.1, 0.975], [0.25, 0.92], [0.4, 0.8], [0.55, 0.46], [0.75, 0.37], [0.88, 0.14], [1, 0.1]]; let i = 1; while (p[i][0] < l) i++; const [a, x] = p[i - 1], [c, y] = p[i]; return lkRgb(l < 0.45 ? 75 : 225, l < 0.45 ? 0.12 : 0.1, x + (y - x) * (l - a) / (c - a)); } if (h >= 310 || h < 15) return lkRgb(356, 0.74, 0.47); if (h < 70) return lkRgb(223, 0.78, 0.47); if (h < 182) return lkRgb(150, 0.83, 0.27); return lkRgb(223, 0.78, 0.47); }");
line("// B612, (c) 2012", () => "// Patrick Hand, (c) 2010-2012 Patrick Wagesreiter, SIL Open Font License 1.1 (https://openfontlicense.org). Digits made the same width");
line("const FONT65 = ", () => 'const FONT65 = { "/hand.woff2": "' + b64("hand.woff2") + '" };');
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
