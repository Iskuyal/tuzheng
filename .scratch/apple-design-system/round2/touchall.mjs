
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const routes=[["/","home"],["/audit?sample=multi-claims","audit"],["/source-audit?sample=cpi-2025-12","source"],["/settings","settings"]];
const rows=[];
for(const scheme of ["light","dark"]){
 for(const w of [1440,390,320]){
  const ctx=await b.newContext({viewport:{width:w,height:900},colorScheme:scheme});
  const p=await ctx.newPage();
  for(const [u,name] of routes){
   await p.goto("http://127.0.0.1:5173"+u,{waitUntil:"networkidle"});
   await p.waitForTimeout(600);
   const bad=await p.evaluate(()=>[...document.querySelectorAll("a,button,input,select,textarea,[role=button],summary,label[for]")].filter(e=>{const r=e.getBoundingClientRect();const cs=getComputedStyle(e);return r.width>0&&r.height>0&&cs.visibility!=="hidden"&&!(r.width>=44&&r.height>=44);}).map(e=>{const r=e.getBoundingClientRect();const pg=e.parentElement;return tag=e.tagName,{tag:e.tagName,cls:(e.className||"").toString().slice(0,34),txt:(e.textContent||"").trim().replace(/\s+/g," ").slice(0,14),w:+r.width.toFixed(1),h:+r.height.toFixed(1),disp:getComputedStyle(e).display,parent:pg?pg.tagName+"."+(pg.className||"").toString().slice(0,26):""};}));
   for(const x of bad) rows.push({...x,k:scheme+"@"+w+"/"+name});
  }
  await ctx.close();
 }
}
await b.close();
const seen=new Map();
for(const r of rows){const id=r.tag+"|"+r.cls+"|"+r.txt+"|"+r.w+"x"+r.h;if(!seen.has(id))seen.set(id,{...r,where:[]});seen.get(id).where.push(r.k);}
for(const [,v] of seen) console.log(v.tag,v.cls,"«"+v.txt+"»",v.w+"x"+v.h,v.disp,"parent="+v.parent,"n="+v.where.length,v.where.slice(0,3).join(","));
console.log("TOTAL distinct",seen.size);
