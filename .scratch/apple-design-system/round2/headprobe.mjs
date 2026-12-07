import { chromium } from '@playwright/test';
const base='http://127.0.0.1:5173';
const routes=[['home','/'],['audit','/audit?sample=multi-claims'],['source','/source-audit?sample=cpi-2025-12'],['settings','/settings']];
const browser=await chromium.launch({channel:'msedge',headless:true});
const out={};
for (const scheme of ['light','dark']) {
  for (const [name,p] of routes) {
    const ctx=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:scheme});
    const page=await ctx.newPage();
    await page.goto(base+p,{waitUntil:'networkidle'});
    await page.waitForTimeout(1200);
    const hs=await page.evaluate(()=>[...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(e=>{
      const r=e.getBoundingClientRect(); const cs=getComputedStyle(e);
      const vis = r.width>0&&r.height>0;
      return {tag:e.tagName,size:parseFloat(cs.fontSize),w:Math.round(r.width),vis,
        cls:e.className||'', txt:(e.textContent||'').replace(/\s+/g,' ').trim().slice(0,30)};
    }));
    out[scheme+'/'+name]=hs.filter(h=>h.vis);
    await ctx.close();
  }
}
await browser.close();
console.log(JSON.stringify(out,null,1));
