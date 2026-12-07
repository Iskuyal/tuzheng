
import { chromium } from "@playwright/test";
const out="D:/tuzheng-main/.scratch/apple-design-system/round2/shots";
const fs=await import("node:fs"); fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({channel:"msedge",headless:true});
async function shot(scheme,w,h,path,name,clip){
  const ctx=await b.newContext({viewport:{width:w,height:h},colorScheme:scheme,deviceScaleFactor:1});
  const p=await ctx.newPage();
  await p.goto("http://127.0.0.1:5173"+path,{waitUntil:"networkidle"});
  await p.waitForTimeout(700);
  await p.screenshot({path:out+"/"+name+".png", clip});
  await ctx.close();
}
await shot("light",1440,760,"/audit","audit-empty-light",{x:0,y:0,width:1440,height:760});
await shot("dark",1440,760,"/audit","audit-empty-dark",{x:0,y:0,width:1440,height:760});
await shot("light",1440,320,"/settings","settings-nav-light",{x:0,y:0,width:1440,height:120});
await shot("dark",1440,320,"/settings","settings-nav-dark",{x:0,y:0,width:1440,height:120});
await b.close();
console.log("ok");
