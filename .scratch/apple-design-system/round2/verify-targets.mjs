
import { chromium } from "@playwright/test";
const b=await chromium.launch({channel:"msedge",headless:true});
const p=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
await p.goto("http://127.0.0.1:5173/source-audit?sample=cpi-2025-12",{waitUntil:"networkidle"});
await p.waitForTimeout(900);
const v=await p.evaluate(()=>{const e=document.querySelector(".source-voice-button");if(!e)return null;const r=e.getBoundingClientRect();return {w:+r.width.toFixed(1),h:+r.height.toFixed(1)};});
console.log("voice:",JSON.stringify(v));
const nav=await p.evaluate(()=>[...document.querySelectorAll(".audit-step-nav a")].map(a=>{const r=a.getBoundingClientRect();return a.textContent.trim()+" "+r.width.toFixed(0)+"x"+r.height.toFixed(0);}));
await p.goto("http://127.0.0.1:5173/audit?sample=multi-claims",{waitUntil:"networkidle"});
await p.waitForTimeout(900);
const st=await p.evaluate(()=>[...document.querySelectorAll(".audit-step-nav a")].map(a=>{const r=a.getBoundingClientRect();return a.textContent.trim()+" "+r.width.toFixed(0)+"x"+r.height.toFixed(0);}));
const tg=await p.evaluate(()=>{const e=document.querySelector(".pixel-ruler-manual-toggle");if(!e)return null;const r=e.getBoundingClientRect();return r.width.toFixed(0)+"x"+r.height.toFixed(0);});
console.log("step-nav:",JSON.stringify(st));
console.log("ruler toggle:",tg);
await b.close();
