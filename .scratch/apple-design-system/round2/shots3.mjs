
import { chromium } from "@playwright/test";
const out="D:/tuzheng-main/.scratch/apple-design-system/round2/shots";
const b=await chromium.launch({channel:"msedge",headless:true});
for(const scheme of ["light","dark"]){
 const ctx=await b.newContext({viewport:{width:1440,height:900},colorScheme:scheme});
 const p=await ctx.newPage();
 await p.goto("http://127.0.0.1:5173/source-audit",{waitUntil:"networkidle"});
 await p.waitForTimeout(700);
 const el=await p.$(".source-image-empty");
 if(el) await el.screenshot({path:out+"/source-empty-"+scheme+".png"}); else console.log("missing",scheme);
 await ctx.close();
}
await b.close(); console.log("ok");
