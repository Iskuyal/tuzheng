
const fs=require('fs');
const d=JSON.parse(fs.readFileSync('D:/tuzheng-main/.scratch/apple-design-system/round2/measure-after2/raw.json','utf8'));
const keys=Object.keys(d.widths).filter(k=>!k.includes(':menu-open'));
console.log('probes:',keys.length);
let dashed=0, overflow=[], hRej=[];
const order=['H1','H2','H3','H4','H5','H6'];
for(const k of keys){
  const x=d.widths[k];
  dashed+=x.dashed.length;
  if(x.dashed.length)console.log('DASHED',k,JSON.stringify(x.dashed.slice(0,2)));
  if(x.overflow>1)overflow.push(k+':'+x.overflow);
  const hs=x.headings.map(h=>({tag:h.tag,size:h.size,text:h.text}));
  const h1=hs.filter(h=>h.tag==='H1');
  if(h1.length!==1)hRej.push(k+' h1='+h1.length);
  const byTag={}; for(const h of hs){(byTag[h.tag]=byTag[h.tag]||new Set()).add(h.size);}
  for(const t in byTag) if(byTag[t].size>1) hRej.push(k+' '+t+' '+[...byTag[t]].join('/'));
  const st=[];
  for(const h of hs){const lv=order.indexOf(h.tag);while(st.length&&st[st.length-1].lv>=lv)st.pop();
    if(st.length){const p=st[st.length-1];if(h.size>p.size+0.01)hRej.push(k+' '+h.tag+h.size+'>'+p.tag+p.size);} st.push({lv,size:h.size});}
}
console.log('dashed:',dashed,'overflow:',overflow.length?overflow.join(','):'none');
console.log('heading issues:',hRej.length); hRej.slice(0,20).forEach(s=>console.log('  ',s));
// nav
console.log('\n=== nav (light) ===');
for(const w of [320,390,640,641,833,1024,1440]){
  const x=d.widths['light@'+w+'home'];
  console.log(w,'nav='+x.navFold.navDisplay,'btn='+x.navFold.btnDisplay,'btnH='+x.navFold.btnH,'hdrH='+x.navFold.headerH,'| '+x.navLinks.map(l=>(l.visible?'V':'x')+l.text+l.w+'x'+l.h).join(' '));
}
console.log('\n=== nav dark ===');
for(const w of [320,640,641,833,1440]){
  const x=d.widths['dark@'+w+'home'];
  console.log(w,'nav='+x.navFold.navDisplay,'btn='+x.navFold.btnDisplay,'| '+x.navLinks.map(l=>(l.visible?'V':'x')+l.text+l.w+'x'+l.h).join(' '));
}
// menu-open state on settings (current page)
console.log('\n=== menu-open @390 settings (light) ===');
console.log(JSON.stringify(d.widths['light@390settings:menu-open']));
