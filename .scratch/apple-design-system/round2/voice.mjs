
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const out={};
for(const scheme of ["light","dark"]){
  const ctx=await b.newContext({viewport:{width:1440,height:900},colorScheme:scheme});
  const p=await ctx.newPage();
  await p.goto("http://127.0.0.1:5173/source-audit?sample=cpi-2025-12",{waitUntil:"networkidle"});
  await p.waitForTimeout(900);
  out[scheme]=await p.evaluate(()=>{
    const vb=document.querySelector(".source-voice-button");
    const r=vb?vb.getBoundingClientRect():null;
    const hs=[...document.querySelectorAll("main h1,main h2,main h3")].filter(e=>e.getBoundingClientRect().height>0).map(e=>e.tagName+":"+parseFloat(getComputedStyle(e).fontSize));
    // buttons/controls under 44
    const bad=[...document.querySelectorAll("button,a,input,select,textarea,[role=button],label[for]")].filter(e=>{const b=e.getBoundingClientRect();const cs=getComputedStyle(e);return b.width>0&&b.height>0&&cs.visibility!=="hidden"&&!(b.width>=44&&b.height>=44);}).map(e=>({tag:e.tagName,cls:e.className&&e.className.toString().slice(0,40),txt:(e.textContent||"").trim().slice(0,10),w:+e.getBoundingClientRect().width.toFixed(1),h:+e.getBoundingClientRect().height.toFixed(1),disp:getComputedStyle(e).display}));
    return {voice:r?{w:+r.width.toFixed(1),h:+r.height.toFixed(1),text:vb.textContent.trim().slice(0,10)}:null,headings:hs,under44:bad};
  });
  await ctx.close();
}
await b.close();
console.log(JSON.stringify(out,null,1).slice(0,3000));
