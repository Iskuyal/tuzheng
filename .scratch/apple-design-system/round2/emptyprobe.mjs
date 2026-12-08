
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const p=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
for(const path of ["/audit","/source-audit"]){
  await p.goto("http://127.0.0.1:5173"+path,{waitUntil:"networkidle"});
  await p.waitForTimeout(800);
  const info=await p.evaluate(()=>{
    const cands=[...document.querySelectorAll("main *")].filter(e=>/empty/i.test(e.className||""));
    return cands.slice(0,12).map(e=>e.tagName+"."+e.className+" "+Math.round(e.getBoundingClientRect().width)+"x"+Math.round(e.getBoundingClientRect().height)+" bd:"+getComputedStyle(e).borderTopStyle);
  });
  console.log(path, JSON.stringify(info,null,1));
}
await b.close();
