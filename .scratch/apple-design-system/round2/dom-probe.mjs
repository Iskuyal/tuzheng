
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const ctx=await b.newContext({viewport:{width:1440,height:1000}});
const p=await ctx.newPage();
await p.goto("http://127.0.0.1:5173/audit?sample=multi-claims",{waitUntil:"networkidle"});
await p.waitForTimeout(600);
const info=await p.evaluate(()=>{
  const out=[];
  for(const el of document.querySelectorAll("main a,main button")){
    const r=el.getBoundingClientRect();
    if(r.width<44||r.height<44){
      const cs=getComputedStyle(el);
      out.push({tag:el.tagName,cls:el.className,text:(el.textContent||"").trim().slice(0,20),w:+r.width.toFixed(1),h:+r.height.toFixed(1),disp:cs.display,parent:(el.parentElement?.className||"").slice(0,60)});
    }
  }
  return out;
});
console.log(JSON.stringify(info,null,1));
await b.close();
