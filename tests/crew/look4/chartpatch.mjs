// the same, for the chart tab's page. All or nothing: if one is missing, the chart keeps its 3.6 look instead of breaking
export default [
['const UP="#36D983",DN="#FF625F",paint=','const UP="rgba(0,0,0,0)",DN=UP,paint='],
['GRID={vertLines:{color:"rgba(150,180,230,.05)"},horzLines:{color:"rgba(150,180,230,.05)"}}','GRID={vertLines:{visible:false},horzLines:{color:"rgba(150,180,230,.075)"}}'],
['fontSize:11,fontFamily:"-apple-system,BlinkMacSystemFont,Inter,Roboto,sans-serif"},rightPriceScale','fontSize:11.5,fontFamily:"Sora,-apple-system,BlinkMacSystemFont,Inter,Roboto,sans-serif"},rightPriceScale'],
['CHT.c.addLineSeries({color:X.d>0?"#36D983":"#FF625F",lineWidth:3,','CHT.c.addLineSeries({color:"rgba(0,0,0,0)",lineWidth:1,'],
['RL.push(RS.createPriceLine({price:v,color:c,lineWidth:2,lineStyle:0,title:n,axisLabelVisible:true,axisLabelColor:c,axisLabelTextColor:"#060A12"}))','{const l=RS.createPriceLine({price:v,color:"#a9dcf5",lineVisible:false,title:"",axisLabelVisible:true,axisLabelColor:"#24465a",axisLabelTextColor:"#e4f5ff"});l.__n=n;RL.push(l)}'],
['RL.map(l=>l.options().title+" "+l.options().price)','RL.map(l=>l.__n+" "+l.options().price)'],
['rOwn();rDraw();rTag()}','rOwn();rDraw()}'],
['window.__crewRound=x=>{RV=x||null;','window.__crewRX=()=>RX;window.__crewRound=x=>{RV=x||null;'],
['paneViews:()=>RVW,go:','paneViews:()=>[],go:'],
['if(h>=11){x.font="600 10px -apple-system,Inter,Roboto,sans-serif";x.fillStyle="#E6EEFC";x.textBaseline="middle";x.fillText("FVG",a+5,y1+h/2+.5)}',''],
['x.fillStyle=g.d>0?"rgba(107,160,255,.85)":"rgba(255,98,95,.75)";','x.fillStyle=g.d>0?"rgba(107,160,255,.4)":"rgba(255,98,95,.4)";'],
['x.fillStyle=g.d>0?"rgba(76,134,255,.24)":"rgba(255,98,95,.2)";','x.fillStyle=g.d>0?"rgba(76,134,255,.12)":"rgba(255,98,95,.13)";'],
['font:700 11px -apple-system,Inter,Roboto,sans-serif;padding:4px 8px;border-radius:6px;border:1px solid";v.appendChild(e)}','font:700 12.5px Sora,sans-serif";const w=document.querySelector("#heroChart")||v;w.parentNode.insertBefore(e,w)}'],
['e.style.color=e.style.borderColor=t[1]','e.style.color=t[1]'],
['if(e.style.display!=="block")e.style.display="block"};\nlet rTch','if(e.style.display!=="inline-block")e.style.display="inline-block"};\nlet rTch'],
['idle&&(sp>8||sp<-1)','idle&&(sp>(window.__ro64||7)+1||sp<-1)'],
["$(\"#px\").textContent=q.price?\"$\"+f(q.price,coin):\"--\";","const cm=x=>x.replace(/^\\d+(?=\\.)/,n=>n.replace(/\\B(?=(\\d{3})+$)/g,\",\"));$(\"#px\").textContent=q.price?\"$\"+cm(f(q.price,coin)):\"--\";"],
["target $${f(q.target-(q.basis||0),coin)} on Coinbase · Kalshi $${f(q.target,coin)}</span>`","target $${cm(f(q.target-(q.basis||0),coin))} (Kalshi $${cm(f(q.target,coin))})</span>`"]
];
