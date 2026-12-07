
import { chromium } from "@playwright/test";
const out="D:/tuzheng-main/.scratch/apple-design-system/round2/shots";
const b=await chromium.launch({channel:"msedge",headless:true});
for(const scheme of ["light","dark"]){
 const ctx=await b.newContext({viewport:{width:1440,height:1000},colorScheme:scheme});
 const p=await ctx.newPage();
 await p.goto("http://127.0.0.1:5173/",{waitUntil:"networkidle"});
 await p.waitForTimeout(700);
 const f=await p.$(".room-footer"); if(f) await f.screenshot({path:out+"/home-footer-"+scheme+".png"});
 const sp=await p.$(".room-specimen-inner"); if(sp) await sp.screenshot({path:out+"/specimen-"+scheme+".png"});
 await p.goto("http://127.0.0.1:5173/settings",{waitUntil:"networkidle"});
 await p.waitForTimeout(900);
 const rt=await p.$(".settings-runtime"); if(rt) await rt.screenshot({path:out+"/settings-runtime-"+scheme+".png"});
 const sf=await p.$(".settings-footer"); if(sf) await sf.screenshot({path:out+"/settings-footer-"+scheme+".png"});
 await ctx.close();
}
await b.close(); console.log("ok");
