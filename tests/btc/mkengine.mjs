// node mkengine.mjs   engine-2.1.js + engine3.mjs = engine-3.0.js
import fs from "fs";import {ENGINE3,LOOK3,REST3} from "./engine3.mjs";const h=f=>new URL(f,import.meta.url);let s=fs.readFileSync(h("engine-2.1.js"),"utf8");
for(const [a,b] of [...ENGINE3,...LOOK3,...REST3]){const k=s.split(a).length-1;if(k!==1)throw new Error("found "+k+" times: "+a.slice(0,110));s=s.split(a).join(b)}
fs.writeFileSync(h("engine-3.0.js"),s);console.log("engine-3.0.js",s.length);
