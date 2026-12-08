
import { chromium } from "@playwright/test";
const out="D:/tuzheng-main/.scratch/apple-design-system/round2/shots";
const b=await chromium.launch({channel:"msedge",headless:true});
async function shot(scheme,w,h,path,name,sel){
  const ctx=await b.newContext({viewport:{width:w,height:h},colorScheme:scheme});
  const p=await ctx.newPage();
  await p.goto("http://127.0.0.1:5173"+path,{waitUntil:"networkidle"});
  await p.waitForTimeout(700);
  if(sel){ const el=await p.$(sel); if(el) await el.screenshot({path:out+"/"+name+".png"}); else console.log("no sel",name); }
  else await p.screenshot({path:out+"/"+name+".png"});
  await ctx.close();
}
await shot("light",1440,900,"/","home-upload-light",".room-hero");
await shot("dark",1440,900,"/","home-upload-dark",".room-hero");
await shot("light",1440,900,"/audit","review-empty-light",".review-empty");
await shot("dark",1440,900,"/audit","review-empty-dark",".review-empty");
await b.close(); console.log("ok");
