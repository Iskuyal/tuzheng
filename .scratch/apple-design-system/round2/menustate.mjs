
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
for(const scheme of ["light","dark"]){
 for(const w of [320,390,640]){
  const ctx=await b.newContext({viewport:{width:w,height:800},colorScheme:scheme});
  const p=await ctx.newPage();
  await p.goto("http://127.0.0.1:5173/source-audit",{waitUntil:"networkidle"});
  await p.waitForTimeout(500);
  const btn=await p.$(".mobile-menu-button");
  const pre=await p.evaluate(()=>{const n=document.querySelector(".site-nav");return getComputedStyle(n).display;});
  await btn.click(); await p.waitForTimeout(350);
  const post=await p.evaluate(()=>{
    const nav=document.querySelector(".site-nav");
    const links=[...nav.querySelectorAll("a")].map(a=>{const r=a.getBoundingClientRect();const cs=getComputedStyle(a);
      return {t:a.textContent.trim(),w:Math.round(r.width),h:Math.round(r.height),active:a.classList.contains("active"),color:cs.color,bg:cs.backgroundColor,weight:cs.fontWeight,bd:cs.borderTopWidth+" "+cs.borderTopStyle};});
    const hdr=document.querySelector(".room-header").getBoundingClientRect();
    const btnEl=document.querySelector(".mobile-menu-button").getBoundingClientRect();
    return {display:getComputedStyle(nav).display,links,hdrH:Math.round(hdr.height),btn:Math.round(btnEl.width)+"x"+Math.round(btnEl.height)};
  });
  console.log(scheme,w,"closedNav:"+pre,JSON.stringify(post));
  await ctx.close();
 }
}
await b.close();
