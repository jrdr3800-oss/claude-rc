// Builds Oshi 6.1.6 from Oshi 6.1.5: node build-6.1.6.mjs "<in>" "<out>"
// 6.1.6 = the note on a call says when the bad-hour guard paused real money. Wording only: no rule, order or price changes.
import fs from "fs";const [, , IN, OUT] = process.argv;let s = fs.readFileSync(IN, "utf8");
const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error("not once: " + a.slice(0, 60)); s = s.split(a).join(b); };
rep('const BUILD = "6.1.5";', 'const BUILD = "6.1.6";');
rep(': null) : "not a pick for your real-money setting"; // 5.2.8', ': null) : !MIRROR(RCUR) && RCUR.tiers !== "manual" && (o.tier === "plus" ? RCUR.tiers !== "classic" : RCUR.tiers !== "plus") && rHourSkip(RCUR, Date.now()) ? "paused this hour: " + etHour(Date.now()) + ":00 ET is a losing hour in her record" : "not a pick for your real-money setting"; // 5.2.8, 6.1.6: says when the bad-hour guard is the reason');
fs.writeFileSync(OUT, s);
