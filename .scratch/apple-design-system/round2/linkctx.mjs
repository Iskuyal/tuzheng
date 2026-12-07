
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const p=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
const routes=[["/","home"],["/source-audit","source"],["/settings","settings"]];
for(const [path,name] of routes){
 await p.goto("http://127.0.0.1:5173"+path,{waitUntil:"networkidle"});
 await p.waitForTimeout(700);
 const info=await p.evaluate(()=>{
  const out=[];
  for(const el of document.querySelectorAll("main a")){
   const r=el.getBoundingClientRect(); if(r.height>=44||r.width<1) continue;
   const cs=getComputedStyle(el);
   out.push({t:(el.textContent||"").trim().slice(0,18),h:+r.height.toFixed(1),w:+r.width.toFixed(1),disp:cs.display,
     inP:!!el.closest("p"), parent:el.parentElement.tagName+"."+String(el.parentElement.className).slice(0,40),
     cls:String(el.className).slice(0,40), sib:el.parentElement.children.length});
  }
  return out;
 });
 console.log(name, JSON.stringify(info,null,1));
}
await b.close();
