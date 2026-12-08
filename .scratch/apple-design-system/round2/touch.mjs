
import { chromium } from "@playwright/test";
const routes=[["/","home"],["/audit?sample=multi-claims","audit"],["/source-audit?sample=cpi-2025-12","source"],["/settings","settings"]];
const b=await chromium.launch({channel:"msedge",headless:true});
for(const scheme of ["light","dark"]){
 const ctx=await b.newContext({viewport:{width:1440,height:1000},colorScheme:scheme});
 const p=await ctx.newPage();
 for(const [path,name] of routes){
  await p.goto("http://127.0.0.1:5173"+path,{waitUntil:"networkidle"});
  await p.waitForTimeout(700);
  const bad=await p.evaluate(()=>{
   const inlineInline=(el)=>{ const cs=getComputedStyle(el); const inP=el.closest("p,li,small,caption,figcaption"); return cs.display==="inline"&&!!inP; };
   const out=[];
   for(const el of document.querySelectorAll("main a,main button,main input,main select,main textarea,main label[for],[role=button]")){
     const r=el.getBoundingClientRect();
     if(r.width<1||r.height<1) continue;
     if(getComputedStyle(el).visibility==="hidden") continue;
     if(inlineInline(el)) continue;
     if(el.tagName==="INPUT"&&["hidden"].includes(el.type)) continue;
     if(r.width<44||r.height<44) out.push(el.tagName+"."+(el.className||"")+" «"+(el.textContent||"").trim().slice(0,16)+"» "+r.width.toFixed(1)+"x"+r.height.toFixed(1));
   }
   return [...new Set(out)];
  });
  // menu-open state at 390
  let badMenu=[];
  if(true){
    await p.setViewportSize({width:390,height:900});
    await p.waitForTimeout(200);
    const btn=await p.$(".mobile-menu-button");
    if(btn){ await btn.click(); await p.waitForTimeout(350); }
    badMenu=await p.evaluate(()=>{const out=[];for(const el of document.querySelectorAll(".site-nav a,.mobile-menu-button,main button")){const r=el.getBoundingClientRect();if(r.width<1||r.height<1)continue;if(r.width<44||r.height<44)out.push(el.tagName+"."+(el.className||"")+" «"+(el.textContent||"").trim().slice(0,12)+"» "+r.width.toFixed(0)+"x"+r.height.toFixed(0));}return [...new Set(out)];});
    await p.setViewportSize({width:1440,height:1000});
    await p.waitForTimeout(200);
  }
  console.log(scheme,name,"sub44:",bad.length,"menu390:",badMenu.length);
  bad.forEach(s=>console.log("   -",s));
  badMenu.forEach(s=>console.log("   m-",s));
 }
 await ctx.close();
}
await b.close();
