
const fs=require('fs');
const d=JSON.parse(fs.readFileSync('D:/tuzheng-main/.scratch/apple-design-system/round2/measure-final/raw.json','utf8'));
const keys=Object.keys(d.widths).filter(k=>!k.includes(':menu-open'));
console.log('probes:',keys.length);
let dashed=0,ov=[],hIss=[];
const order=['H1','H2','H3','H4','H5','H6'];
for(const k of keys){const x=d.widths[k];dashed+=x.dashed.length;
 if(x.overflow>1)ov.push(k+':'+x.overflow);
 const hs=x.headings,h1=hs.filter(h=>h.tag==='H1');
 if(h1.length!==1)hIss.push(k+' H1='+h1.length);
 const by={};for(const h of hs)(by[h.tag]=by[h.tag]||new Set()).add(h.size);
 for(const t in by)if(by[t].size>1)hIss.push(k+' '+t+'='+[...by[t]].join('/'));
 const st=[];for(const h of hs){const lv=order.indexOf(h.tag);while(st.length&&st[st.length-1].lv>=lv)st.pop();
  if(st.length&&h.size>st[st.length-1].size+0.01)hIss.push(k+' '+h.tag+h.size+'>'+st[st.length-1].tag+st[st.length-1].size);st.push({lv,size:h.size});}
}
console.log('dashed',dashed,'overflow',ov.join(',')||'none','headingIssues',hIss.length);
// nav folding matrix
for(const s of ['light','dark'])for(const w of [320,390,640,641,833,1024,1440]){
 const x=d.widths[s+'@'+w+'home'];
 const vis=x.navLinks.filter(l=>l.visible);
 console.log('NAV',s,w,x.navFold.navDisplay,x.navFold.btnDisplay,'hdr'+x.navFold.headerH,'visible='+vis.length+' '+vis.map(l=>l.text+':'+l.w+'x'+l.h).join(','));
}
// dark blocks
let bright=0;for(const k of keys)if(k.startsWith('dark'))bright+=d.widths[k].brightBlocks.length;
console.log('dark brightBlocks',bright);
// touch (non-inline) distinct
const agg=new Map();
for(const k of keys)for(const t of d.widths[k].smallTargets){const id=t.tag+'|'+(t.cls||'')+'|'+(t.text||'').slice(0,12);if(!agg.has(id))agg.set(id,t);}
console.log('sub44 distinct',agg.size);
for(const [,t] of agg)console.log('   ',t.tag,t.cls,'«'+(t.text||'').slice(0,16)+'»',t.w.toFixed(1)+'x'+t.h.toFixed(1));
