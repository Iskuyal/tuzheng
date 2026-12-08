
const fs=require('fs');
const d=JSON.parse(fs.readFileSync('D:/tuzheng-main/.scratch/apple-design-system/round2/measure-after/raw.json','utf8'));
const keys=Object.keys(d.widths).filter(k=>!k.includes(':menu-open'));
console.log('probes:',keys.length);
let dashedTotal=0, overflow=[], hRejects=[];
for(const k of keys){
  const x=d.widths[k];
  dashedTotal+=x.dashed.length;
  if(x.dashed.length) console.log(' DASHED',k,JSON.stringify(x.dashed.slice(0,3)));
  if(x.overflow>1) overflow.push(k+':'+x.overflow);
  // heading hierarchy
  const hs=x.headings.map(h=>({tag:h.tag,size:h.size,text:h.text}));
  const h1s=hs.filter(h=>h.tag==='H1');
  if(h1s.length!==1) hRejects.push(k+' h1count='+h1s.length);
  // same-level same-size
  const byTag={};
  for(const h of hs){ (byTag[h.tag]=byTag[h.tag]||new Set()).add(h.size); }
  for(const t in byTag){ if(byTag[t].size>1) hRejects.push(k+' '+t+' sizes '+[...byTag[t]].join('/')); }
  // child > parent inversion
  const order=['H1','H2','H3','H4','H5','H6'];
  let stack=[];
  for(const h of hs){
    const lv=order.indexOf(h.tag);
    while(stack.length && stack[stack.length-1].lv>=lv) stack.pop();
    if(stack.length){ const p=stack[stack.length-1]; if(h.size>p.size+0.01) hRejects.push(k+' '+h.tag+'('+h.size+')>'+p.tag+'('+p.size+') «'+h.text+'» under «'+p.text+'»'); }
    stack.push({lv,size:h.size,tag:h.tag,text:h.text});
  }
}
console.log('\ndashedTotal',dashedTotal,'overflow',overflow.length?overflow.join(','):'none');
console.log('heading issues:',hRejects.length);
hRejects.slice(0,40).forEach(s=>console.log('  ',s));
