
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const out={};
for(const scheme of ["light","dark"]){
  const ctx=await b.newContext({viewport:{width:1440,height:900},colorScheme:scheme});
  const p=await ctx.newPage();
  await p.goto("http://127.0.0.1:5173/settings",{waitUntil:"networkidle"});
  await p.waitForTimeout(400);
  out[scheme]=await p.evaluate(()=>{
    const h=document.querySelector(".room-header");
    const cs=getComputedStyle(h);
    return {rect:+h.getBoundingClientRect().height.toFixed(2),clientH:h.clientHeight,minH:cs.minHeight,borderBottom:cs.borderBottomWidth};
  });
  await ctx.close();
}
await b.close();console.log(JSON.stringify(out));
