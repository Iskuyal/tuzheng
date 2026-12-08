
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const routes=[["/","home"],["/audit?sample=multi-claims","audit"],["/source-audit?sample=cpi-2025-12","source"],["/settings","settings"]];
const widths=[320,390,640,641,833,1024,1440];
const res={nav:{},headings:{},voice:null,headerH:{}};
for(const scheme of ["light","dark"]){
 for(const w of widths){
  const ctx=await b.newContext({viewport:{width:w,height:900},colorScheme:scheme});
  const p=await ctx.newPage();
  await p.goto("http://127.0.0.1:5173/audit",{waitUntil:"networkidle"});
  await p.waitForTimeout(350);
  const nav=await p.evaluate(()=>{
    const nav=document.querySelector(".site-nav");
    const btn=document.querySelector(".mobile-menu-button");
    const hdr=document.querySelector(".room-header");
    const links=[...nav.querySelectorAll("a")].filter(a=>a.getBoundingClientRect().width>0);
    const cur=nav.querySelector("a.active");
    const cs=cur?getComputedStyle(cur):null;
    return {navDisp:getComputedStyle(nav).display,btnDisp:getComputedStyle(btn).display,visibleLinks:links.length,
      hdrH:+hdr.getBoundingClientRect().height.toFixed(1),navH:+nav.getBoundingClientRect().height.toFixed(1),
      linkH:links.length?+links[0].getBoundingClientRect().height.toFixed(1):null,
      curText:cur?cur.textContent.trim():null,curBg:cs?cs.backgroundColor:null,curW:cs?cs.fontWeight:null,curBd:cs?cs.borderTopWidth+" "+cs.borderTopStyle:null};
  });
  res.nav[scheme+"@"+w]=nav;
  await ctx.close();
 }
}
// headings + voice button
for(const scheme of ["light","dark"]){
 for(const [u,name] of routes){
  const ctx=await b.newContext({viewport:{width:1440,height:900},colorScheme:scheme});
  const p=await ctx.newPage();
  await p.goto("http://127.0.0.1:5173"+u,{waitUntil:"networkidle"});
  await p.waitForTimeout(700);
  const hs=await p.evaluate(()=>[...document.querySelectorAll("main h1,main h2,main h3,main h4")].filter(e=>{const r=e.getBoundingClientRect();const cs=getComputedStyle(e);return r.width>0&&r.height>0&&cs.visibility!=="hidden";}).map(e=>({tag:e.tagName,size:parseFloat(getComputedStyle(e).fontSize),text:e.textContent.trim().slice(0,20)})));
  res.headings[scheme+"@"+name]=hs;
  if(name==="source"){
    const vb=await p.evaluate(()=>{const b=document.querySelector(".source-voice-button"); if(!b) return null; const r=b.getBoundingClientRect(); return {w:+r.width.toFixed(1),h:+r.height.toFixed(1),text:b.textContent.trim().slice(0,12)};});
    if(vb) res.voice=vb;
  }
  await ctx.close();
 }
}
await b.close();
console.log(JSON.stringify(res,null,1));
