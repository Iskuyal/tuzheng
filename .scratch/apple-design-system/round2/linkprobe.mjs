
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const p=await (await b.newContext({viewport:{width:1440,height:1000}})).newPage();
await p.goto("http://127.0.0.1:5173/settings",{waitUntil:"networkidle"});
await p.waitForTimeout(500);
const info=await p.evaluate(()=>{
 const out=[];
 for(const el of document.querySelectorAll("main a")){
   const r=el.getBoundingClientRect();
   if(r.height>=44||r.width<1) continue;
   const cs=getComputedStyle(el);
   out.push({t:(el.textContent||"").trim().slice(0,20),w:+r.width.toFixed(0),h:+r.height.toFixed(0),disp:cs.display,border:cs.borderTopWidth+" "+cs.borderTopStyle,bg:cs.backgroundColor,pad:cs.padding,parent:el.parentElement?.tagName+"."+el.parentElement?.className, gp:el.parentElement?.parentElement?.tagName+"."+el.parentElement?.parentElement?.className});
 }
 return out;
});
console.log(JSON.stringify(info,null,1));
await b.close();
