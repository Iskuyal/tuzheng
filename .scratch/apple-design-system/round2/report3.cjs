
const fs=require('fs');
const d=JSON.parse(fs.readFileSync('D:/tuzheng-main/.scratch/apple-design-system/round2/measure-after2/raw.json','utf8'));
const keys=Object.keys(d.widths).filter(k=>!k.includes(':menu-open'));
let dark=0, list=[];
for(const k of keys){ if(!k.startsWith('dark')) continue; const x=d.widths[k];
  if(x.brightBlocks.length){dark+=x.brightBlocks.length; list.push(k+' '+JSON.stringify(x.brightBlocks.slice(0,3)));}}
console.log('dark bright blocks:',dark); list.slice(0,6).forEach(s=>console.log(' ',s));
// nav link detail at 1440 both schemes, every route
for(const scheme of ['light','dark']) for(const route of ['home','audit','source','settings']){
  const x=d.widths[scheme+'@1440'+route];
  console.log(scheme,route,'|',x.navLinks.map(l=>l.text+'['+(l.cls||'').replace('site-nav-link','')+'] '+l.color+' bg'+l.bg+' bd'+l.border+' w'+l.weight+' '+l.w+'x'+l.h).join(' ; '));
}
