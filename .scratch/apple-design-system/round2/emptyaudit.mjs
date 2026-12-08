
import { chromium } from "@playwright/test";
const out="D:/tuzheng-main/.scratch/apple-design-system/round2/shots";
const b=await chromium.launch({channel:"msedge",headless:true});
for(const scheme of ["light","dark"]){
 const ctx=await b.newContext({viewport:{width:1440,height:1000},colorScheme:scheme});
 const p=await ctx.newPage();
 await p.goto("http://127.0.0.1:5173/audit",{waitUntil:"networkidle"});
 await p.waitForTimeout(1000);
 const info=await p.evaluate(()=>{
   const out=[];
   for(const el of document.querySelectorAll(".review-empty,.cross-empty,.source-image-empty,main *")){
     const bs=getComputedStyle(el).borderTopStyle;
     if(bs==="dashed"||bs==="dotted") out.push(el.tagName+"."+el.className+" "+bs);
   }
   const re=document.querySelector(".review-empty");
   return {dashed:out, re: re? {w:Math.round(re.getBoundingClientRect().width),h:Math.round(re.getBoundingClientRect().height),bs:getComputedStyle(re).borderTopStyle,bg:getComputedStyle(re).backgroundColor}:null};
 });
 console.log(scheme, JSON.stringify(info));
 if(info.re){const el=await p.$(".review-empty"); await el.screenshot({path:out+"/review-empty-"+scheme+".png"});}
 await ctx.close();
}
await b.close();
