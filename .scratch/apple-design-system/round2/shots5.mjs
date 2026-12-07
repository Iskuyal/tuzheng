
import { chromium } from "@playwright/test";
const out="D:/tuzheng-main/.scratch/apple-design-system/round2/shots";
const b=await chromium.launch({channel:"msedge",headless:true});
for(const [w,name] of [[641,"nav-641"],[833,"nav-833"],[320,"nav-320"]]){
 const ctx=await b.newContext({viewport:{width:w,height:400}});
 const p=await ctx.newPage();
 await p.goto("http://127.0.0.1:5173/audit",{waitUntil:"networkidle"});
 await p.waitForTimeout(600);
 if(w===320){ const btn=await p.$(".mobile-menu-button"); if(btn){await btn.click(); await p.waitForTimeout(400);} }
 await p.screenshot({path:out+"/"+name+".png", clip:{x:0,y:0,width:w,height:w===320?330:130}});
 await ctx.close();
}
await b.close(); console.log("ok");
