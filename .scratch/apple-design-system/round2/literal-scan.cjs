
const fs=require('fs'),path=require('path');
const roots=['web'];
const exts=['.css','.vue'];
const out=[];
function walk(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f);const st=fs.statSync(p);
 if(st.isDirectory()){ if(f==='node_modules')continue; walk(p);} else if(exts.some(e=>p.endsWith(e))) check(p);}}
function check(p){const lines=fs.readFileSync(p,'utf8').split('\n');
 lines.forEach((l,i)=>{
   for(const m of l.matchAll(/(font-size|font-weight|border-radius)\s*:\s*([^;]+)/g)){
     const v=m[2].trim();
     if(/^var\(/.test(v)) continue;
     if(/^(0|inherit|initial|unset|revert|none|auto)$/.test(v)) continue;
     if(/border-radius/.test(m[1]) && /^var\(/.test(v)) continue;
     out.push(p+':'+(i+1)+' '+m[1]+': '+v.slice(0,60));
   }
 });
}
for(const r of roots) walk(r);
console.log('literal decls:',out.length); out.slice(0,40).forEach(s=>console.log(' ',s));
