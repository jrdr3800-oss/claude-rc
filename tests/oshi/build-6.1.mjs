// Builds Oshi 6.1 from Oshi 6.0.2: node build-6.1.mjs "<in>" "<out>"
// 6.1 = API v1 for the Oshi Mobile app. Read-only routes plus pairing. No trading rule changes, no orders placed.
import fs from "fs";
const [, , IN, OUT] = process.argv;
let s = fs.readFileSync(IN, "utf8");
const R = (a, b, tag) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error("anchor " + tag + " matched " + n + "x"); s = s.replace(a, () => b); };

R('const BUILD = "6.0.2";', 'const BUILD = "6.1.0";', "build");

// wording: a quote still being there means the entry was potentially fillable, not that the whole order would have filled
R(`note: "couldFill = paper calls whose price was still there for a real order. Their paper result is the honest estimate of what real money can make (it still assumes paper's cash-out price)." };`,
  `note: "couldFill = paper calls whose entry price was still quoted at the check (potentially fillable; size not checked). Their exits are still paper exits. Read every figure with its trade count; small groups prove nothing." };`, "honest-note");

R(`export default {
  async fetch(req, env, ctx) {
    CTX = ctx || null;
    try {
      const url = new URL(req.url);`, fs.readFileSync(new URL("./v1-block.js", import.meta.url), "utf8") + `
export default {
  async fetch(req, env, ctx) {
    CTX = ctx || null;
    try {
      const url = new URL(req.url);
      if (url.pathname.startsWith("/api/v1/")) return await v1Handler(req, url, env);   // 6.1: the Oshi Mobile app`, "router");

fs.writeFileSync(OUT, s);
console.log("wrote", OUT, s.length, "bytes");
