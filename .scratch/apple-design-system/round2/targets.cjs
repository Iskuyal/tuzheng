
const fs=require('fs');
const d=JSON.parse(fs.readFileSync('D:/tuzheng-main/.scratch/apple-design-system/round2/measure-after2/raw.json','utf8'));
const keys=Object.keys(d.widths).filter(k=>!k.includes(':menu-open'));
const agg=new Map();
for(const k of keys){for(const t of d.widths[k].smallTargets){
  const id=t.tag+'|'+(t.cls||'')+'|'+(t.text||'').slice(0,14);
  const cur=agg.get(id)||{...t,keys:[]}; cur.keys.push(k.replace(/@.*/,'')); 
  cur.w=Math.min(cur.w,t.w); cur.h=Math.min(cur.h,t.h); agg.set(id,cur);}}
console.log('distinct small targets:',agg.size);
for(const [id,t] of agg) console.log(' ',t.tag,'"'+t.cls+'"',t.w.toFixed(1)+'x'+t.h.toFixed(1),'«'+ (t.text||'').slice(0,18)+'»');
