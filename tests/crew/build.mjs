// node build.mjs <odds.json> <out>
import fs from "fs";const [,,O,OUT]=process.argv,r=(f)=>fs.readFileSync(new URL(f,import.meta.url),"utf8");
const page=r("page.html").replace("__ODDS__",()=>fs.readFileSync(O,"utf8").trim());fs.writeFileSync(OUT,r("worker.src.js").replace("__PAGE__",()=>JSON.stringify(page).replace(/\u2028|\u2029/g,"")));console.log("wrote",OUT,fs.statSync(OUT).size);
