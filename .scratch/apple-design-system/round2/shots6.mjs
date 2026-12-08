
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const out="D:/tuzheng-main/.scratch/apple-design-system/round2/shots";
for(const [scheme,w] of [["dark",641],["dark",1440],["light",640]]){
 const ctx=await b.newContext({viewport:{width:w,height:320},colorScheme:scheme});
 const p=await ctx.newPage();
 await p.goto("http://127.0.0.1:5173/settings",{waitUntil:"networkidle"});
 await p.waitForTimeout(500);
 await p.screenshot({path:out+"/final-nav-"+scheme+"-"+w+".png", clip:{x:0,y:0,width:w,height:110}});
 await ctx.close();
}
await b.close();console.log("ok");
