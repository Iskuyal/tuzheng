
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
for(const w of [1440,1024,390]){
 const p=await (await b.newContext({viewport:{width:w,height:1000}})).newPage();
 for(const q of ["","?sample=multi-claims"]){
  await p.goto("http://127.0.0.1:5173/audit"+q,{waitUntil:"networkidle"});
  await p.waitForTimeout(900);
  const r=await p.evaluate(()=>{const e=document.querySelector(".review-empty");if(!e)return "absent";const b=e.getBoundingClientRect();return Math.round(b.width)+"x"+Math.round(b.height)+" bs:"+getComputedStyle(e).borderTopStyle+" bg:"+getComputedStyle(e).backgroundColor;});
  console.log(w,q||"(none)",r);
 }
 await p.close();
}
await b.close();
