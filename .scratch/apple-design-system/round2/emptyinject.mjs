
import { chromium } from "@playwright/test";
const out="D:/tuzheng-main/.scratch/apple-design-system/round2/shots";
const b=await chromium.launch({channel:"msedge",headless:true});
for(const scheme of ["light","dark"]){
 const ctx=await b.newContext({viewport:{width:1440,height:900},colorScheme:scheme});
 const p=await ctx.newPage();
 await p.goto("http://127.0.0.1:5173/audit",{waitUntil:"networkidle"});
 await p.waitForTimeout(600);
 const box=await p.evaluate(()=>{
  const host=document.querySelector(".room-audit main, main");
  const d=document.createElement("div");
  d.className="review-empty"; d.id="probe-review-empty";
  d.innerHTML='<span class="review-empty-mark" aria-hidden="true">?</span><strong>读取后，先由你核对每个数字</strong><p>可以先在左侧框选图表区域，再读取标题、数值和单位。</p>';
  host.appendChild(d);
  const r=d.getBoundingClientRect(); const cs=getComputedStyle(d);
  return {w:Math.round(r.width),h:Math.round(r.height),bs:cs.borderTopStyle,bg:cs.backgroundColor,bd:cs.borderTopColor};
 });
 console.log(scheme,JSON.stringify(box));
 const el=await p.$("#probe-review-empty");
 await el.screenshot({path:out+"/review-empty-"+scheme+".png"});
 await ctx.close();
}
await b.close();
