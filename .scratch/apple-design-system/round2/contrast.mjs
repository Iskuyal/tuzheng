
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
function lum(rgb){const [r,g,bb]=rgb.map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);});return 0.2126*r+0.7152*g+0.0722*bb;}
function parse(s){const m=s.match(/rgba?\(([^)]+)\)/);if(!m)return null;const p=m[1].split(",").map(x=>parseFloat(x));return p.slice(0,3);}
function ratio(a,b){const l1=lum(a),l2=lum(b);return ((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05));}
const out={};
for(const scheme of ["light","dark"]){
  const ctx=await b.newContext({viewport:{width:1440,height:900},colorScheme:scheme});
  const p=await ctx.newPage();
  await p.goto("http://127.0.0.1:5173/settings",{waitUntil:"networkidle"});
  await p.waitForTimeout(500);
  out[scheme]=await p.evaluate(()=>{
    const hdr=document.querySelector(".room-header");
    const nav=document.querySelector(".site-nav");
    const links=[...nav.querySelectorAll("a")];
    const headerBg=getComputedStyle(hdr).backgroundColor;
    return {headerBg,links:links.map(a=>{const cs=getComputedStyle(a);return {t:a.textContent.trim(),color:cs.color,bg:cs.backgroundColor,weight:cs.fontWeight,border:cs.borderTopWidth+" "+cs.borderTopStyle,active:a.classList.contains("active"),aria:a.getAttribute("aria-current")};})};
  });
  // sample actual painted bg of header via screenshot pixel? approximate: use element bg
  await ctx.close();
}
for(const s in out){const bg=parse(out[s].headerBg); console.log(s,"headerBg",out[s].headerBg);
  for(const l of out[s].links){const fg=parse(l.color);const lbg=l.bg.startsWith("rgba(0, 0, 0, 0)")?bg:parse(l.bg);console.log("  ",l.t,"active="+l.active,"aria="+l.aria,"fw="+l.weight,"bd="+l.border,"text/bg="+ratio(fg,lbg).toFixed(2)+":1","text/header="+ratio(fg,bg).toFixed(2)+":1");}}
await b.close();
