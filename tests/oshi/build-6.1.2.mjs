// Builds Oshi 6.1.2 from Oshi 6.1.1: node build-6.1.2.mjs "<in>" "<out>"
// 6.1.2 = the regular Oshi page in the Oshi Mobile colours (matte black, lime, emerald). Same page, same features. /?look=classic = old colours.
import fs from "fs";
const [, , IN, OUT] = process.argv;
let s = fs.readFileSync(IN, "utf8");
const R = (a, b, tag) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error("anchor " + tag + " matched " + n + "x"); s = s.replace(a, () => b); };
R('const BUILD = "6.1.1";', 'const BUILD = "6.1.2";', "build");
R(`const APP_PAGE = `, fs.readFileSync(new URL("./look-block.js", import.meta.url), "utf8") + `const APP_PAGE = `, "look");
R(`      return new Response(PAGE, { headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store" } });`,
  `      const classic = url.searchParams.get("look") === "classic";
      if (!classic && !PAGE_MOB) PAGE_MOB = mobLook(PAGE);
      return new Response(classic ? PAGE : PAGE_MOB, { headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store" } });`, "serve");
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length, "bytes");
