// Builds Oshi 6.1.1 from Oshi 6.1: node build-6.1.1.mjs "<in>" "<out>"
// 6.1.1 = the Oshi Mobile design as a light web page at /app (reads /api/v1 only). Engine and main page unchanged.
import fs from "fs";
const [, , IN, OUT] = process.argv;
let s = fs.readFileSync(IN, "utf8");
const R = (a, b, tag) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error("anchor " + tag + " matched " + n + "x"); s = s.replace(a, () => b); };
R('const BUILD = "6.1.0";', 'const BUILD = "6.1.1";', "build");
const page = fs.readFileSync(new URL("./app-page.html", import.meta.url), "utf8");
R(`const V1_CORS = {`, `const APP_PAGE = ${JSON.stringify(page)};   // 6.1.1: the Oshi Mobile look, served at /app\nconst V1_CORS = {`, "page");
R(`      if (url.pathname.startsWith("/api/v1/")) return await v1Handler(req, url, env);`,
  `      if (url.pathname.startsWith("/api/v1/")) return await v1Handler(req, url, env);
      if (url.pathname === "/app" || url.pathname === "/app/") return new Response(APP_PAGE, { headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "no-referrer" } });`, "route");
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length, "bytes");
