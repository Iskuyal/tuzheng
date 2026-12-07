
import { chromium } from "@playwright/test";
const base="http://127.0.0.1:5173";
const routes=[["/","home"],["/audit","audit"],["/source-audit","source"],["/settings","settings"]];
const queries={"/audit":"?sample=multi-claims","/source-audit":"?sample=cpi-2025-12"};
const browser=await chromium.launch({channel:"msedge",headless:true});
for(const scheme of ["light","dark"]){
 for(const width of [1440,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},colorScheme:scheme});
  const page=await ctx.newPage();
  for(const [p,name] of routes){
   await page.goto(base+p+(queries[p]??""),{waitUntil:"networkidle"});
   await page.locator("main h1").first().waitFor();
   await page.waitForTimeout(200);
   const hs=await page.evaluate(()=>[...document.querySelectorAll("main h1,main h2,main h3,main h4,main h5,main h6")].filter(h=>{const r=h.getBoundingClientRect();return r.width>0&&getComputedStyle(h).display!=="none";}).map(h=>({t:h.tagName,s:Math.round(parseFloat(getComputedStyle(h).fontSize)),x:(h.textContent||"").trim().slice(0,26)})));
   console.log(scheme,width,name,"|",hs.map(h=>h.t+":"+h.s+"«"+h.x+"»").join("  "));
  }
  await ctx.close();
 }
}
await browser.close();
