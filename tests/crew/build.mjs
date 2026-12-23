// node build.mjs <odds.json> <out>
import fs from "fs";const [,,O,OUT]=process.argv,r=(f)=>fs.readFileSync(new URL(f,import.meta.url),"utf8");
const b64=(f)=>fs.readFileSync(new URL(f,import.meta.url)).toString("base64");
const WJ=JSON.parse(r("../real/whale.json"));
const page=r("page.html").replace("__ODDS__",()=>fs.readFileSync(O,"utf8").trim());fs.writeFileSync(OUT,r("worker.src.js").replace("__LAB__",()=>r("lab.src.js").trim().replace("__PICKS__",()=>r("lab/picks.json").trim())).replace("__ALERTS__",()=>r("alerts.src.js").trim()+"\n"+r("arena.src.js").trim()+"\n"+r("../real/whale.src.js").trim().replace("__WT__",()=>JSON.stringify(WJ.T)).replace("__WF__",()=>JSON.stringify(WJ.F))+"\n"+r("whales.src.js").trim()).replace("__PAGE__",()=>JSON.stringify(page).replace(/\u2028|\u2029/g,"")));fs.writeFileSync(OUT,fs.readFileSync(OUT,"utf8").replace("__FIRE__",()=>b64("art/fire.webp")).replace("__ICON__",()=>b64("art/icon.png")));console.log("wrote",OUT,fs.statSync(OUT).size);
