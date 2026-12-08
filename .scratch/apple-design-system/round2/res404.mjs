
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const p=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
const bad=[];
p.on("response",r=>{if(r.status()>=400)bad.push(r.status()+" "+r.url());});
p.on("requestfailed",r=>bad.push("FAILED "+r.url()));
await p.goto("http://127.0.0.1:5173/",{waitUntil:"networkidle"});
await p.waitForTimeout(500);
console.log(JSON.stringify(bad,null,1));
await b.close();
