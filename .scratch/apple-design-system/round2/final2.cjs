
const fs=require('fs');
const d=JSON.parse(fs.readFileSync('D:/tuzheng-main/.scratch/apple-design-system/round2/measure-v2/raw.json','utf8'));
const keys=Object.keys(d.widths).filter(k=>!k.includes(':menu-open'));
let dashed=0,ov=[],hIss=[];const order=['H1','H2','H3','H4','H5','H6'];
for(const k of keys){const x=d.widths[k];dashed+=x.dashed.length;if(x.overflow>1)ov.push(k);
 const hs=x.headings;if(hs.filter(h=>h.tag==='H1').length!==1)hIss.push(k+' H1');
 const by={};for(const h of hs)(by[h.tag]=by[h.tag]||new Set()).add(h.size);for(const t in by)if(by[t].size>1)hIss.push(k+' '+t);
 const st=[];for(const h of hs){const lv=order.indexOf(h.tag);while(st.length&&st[st.length-1].lv>=lv)st.pop();if(st.length&&h.size>st[st.length-1].size+0.01)hIss.push(k+' invert');st.push({lv,size:h.size});}}
let bright=0;for(const k of keys)if(k.startsWith('dark'))bright+=d.widths[k].brightBlocks.length;
const agg=new Map();for(const k of keys)for(const t of d.widths[k].smallTargets){const id=t.tag+'|'+(t.cls||'')+'|'+(t.text||'').slice(0,12);if(!agg.has(id))agg.set(id,t);}
console.log('probes',keys.length,'dashed',dashed,'overflow',ov.length,'headingIssues',hIss.length,'darkBright',bright,'sub44',agg.size);
for(const [,t] of agg)console.log('  LEFTOVER',t.tag,t.cls,'«'+(t.text||'').slice(0,14)+'»',t.w.toFixed(1)+'x'+t.h.toFixed(1));
