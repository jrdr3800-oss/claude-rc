// node build.mjs <crew worker.js> <oshi worker.js> <acorn dir> <out>
// Puts the new look around Arena 2's brain. The brain (engine-2.1.js) goes in letter for letter; only its "export default" becomes a name.
// The look's shared pieces are lifted, letter for letter, from the finished crew app, so they are the ones that were already tested. Only what's used comes along.
import fs from "fs";import zlib from "zlib";import path from "path";import {pathToFileURL} from "url";
const [,,CREW,OSHI,AC,OUT]=process.argv,here=f=>new URL(f,import.meta.url),r=f=>fs.readFileSync(here(f),"utf8"),acorn=await import(pathToFileURL(path.join(AC,"node_modules/acorn/dist/acorn.mjs"))),walk=await import(pathToFileURL(path.join(AC,"node_modules/acorn-walk/dist/walk.mjs")));
const once=(h,L,nm)=>{for(const [a,b,n=1] of L){const k=h.split(a).length-1;if(k!==n)throw new Error(`${nm}: found ${k} times instead of ${n}: ${a.slice(0,90)}`);h=h.split(a).join(b)}return h};
// ---- the brain
const eng0=r("engine-2.1.js"),eng=once(eng0,[["\nexport default {","\nconst ENGINE = {"]],"engine");
// ---- the pages, made by the crew app itself and then changed for this Worker
const load=async f=>{const t=here(`./_b${path.basename(f).replace(/\W/g,"")}.mjs`);fs.writeFileSync(t,fs.readFileSync(f,"utf8"));try{return (await import(t.href)).default}finally{fs.unlinkSync(t)}},ctx={waitUntil(){}},get=async(W,p,env={})=>(await W.fetch(new Request("https://x"+p),env,ctx)).text();
const W=await load(CREW),O=await load(OSHI),P=await import("./patch.mjs"),oshi=await get(O,"/");
const page=once(await get(W,"/arena2"),P.PAGE(r("more.js.txt").trim(),r("more.css").trim()),"page"),chart=once(await get(W,"/oshi-chart?a2=1",{BOT:{fetch:async()=>new Response(oshi)}}),P.CHART(r("chart.html").trim()),"chart");
// ---- the shared pieces: everything server.src.js uses and doesn't have itself, and what those use in turn
const src=fs.readFileSync(CREW,"utf8"),mine=r("server.src.js"),parse=s=>acorn.parse(s,{ecmaVersion:2024,sourceType:"module"}),D=new Map();let k=0;
const names=p=>p.type==="Identifier"?[p.name]:p.type==="ObjectPattern"?p.properties.flatMap(x=>names(x.value||x.argument)):p.type==="ArrayPattern"?p.elements.filter(Boolean).flatMap(names):[];
const uses=n=>{const S=new Set();walk.full(n,x=>{if(x.type==="Identifier")S.add(x.name)});return S}; // a name used as a plain word brings in a little too much, never too little
for(const n of parse(src).body){k++;if(n.type==="FunctionDeclaration")D.set(n.id.name,{k,i:0,t:src.slice(n.start,n.end),u:uses(n)});else if(n.type==="ClassDeclaration")D.set(n.id.name,{k,i:0,t:src.slice(n.start,n.end),u:uses(n)});else if(n.type==="VariableDeclaration")n.declarations.forEach((d,i)=>{const o={k,i,t:`${n.kind} ${src.slice(d.start,d.end)};`,u:uses(d)};for(const x of names(d.id))D.set(x,o)})}
const M=parse(mine),have=new Set(M.body.flatMap(n=>n.type==="VariableDeclaration"?n.declarations.flatMap(d=>names(d.id)):n.id?[n.id.name]:[])),need=new Set(),go=S=>{for(const x of S)if(!have.has(x)&&D.has(x)&&!need.has(D.get(x))){need.add(D.get(x));go(D.get(x).u)}};go(uses(M));
const lifted=once([...need].sort((a,b)=>a.k-b.k||a.i-b.i).map(x=>x.t).join("\n"),P.SERVER,"server");
const b64=f=>fs.readFileSync(new URL("../crew/art/"+f,import.meta.url)).toString("base64"),js=x=>JSON.stringify(x).replace(/\u2028|\u2029/g,""),SW=(await get(W,"/sw.js"));
const look=mine.replace("__PAGE__",()=>js(page)).replace("__CHART__",()=>zlib.gzipSync(Buffer.from(chart),{level:9}).toString("base64")).replace("__SWJ__",()=>js(once(SW,P.SW,"sw"))).replace("__ICON2__",()=>b64("icon2.png")).replace("__FONT2__",()=>b64("barlow700.woff2"));
const out=r("shell.src.js").replace("__ENGINE__",()=>eng.trimEnd()).replace("__LIFTED__",()=>lifted).replace("__LOOK__",()=>look.trimEnd());parse(out);
fs.writeFileSync(OUT,out);console.log("wrote",OUT,fs.statSync(OUT).size,"| brain",eng.length,"| lifted",need.size,"pieces",lifted.length,"| page",page.length,"| chart",chart.length);
console.log("lifted:",[...need].sort((a,b)=>a.k-b.k||a.i-b.i).map(x=>x.t.match(/^(?:async )?(?:const|let|function|class)\s+([\w$]+|\S+)/)?.[1]).join(" "));
