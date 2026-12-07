
const fs=require('fs'),path=require('path');
function walk(d,out=[]){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p,out);else if(/\.(css|vue|ts)$/.test(e.name))out.push(p);}return out;}
const files=walk('D:/tuzheng-main/web');
const defs=new Set(),uses=new Map();
for(const f of files){
  const s=fs.readFileSync(f,'utf8');
  for(const m of s.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)) defs.add(m[1]);
  for(const m of s.matchAll(/var\((--[a-zA-Z0-9-]+)\)/g)){
    if(!uses.has(m[1]))uses.set(m[1],new Set());
    uses.get(m[1]).add(path.relative('D:/tuzheng-main',f));
  }
}
const missing=[...uses.keys()].filter(n=>!defs.has(n));
console.log('missing vars:',missing.length);
for(const n of missing)console.log(' ',n,[...uses.get(n)]);
const unused=[...defs].filter(n=>!uses.has(n));
console.log('defined-but-unused:',unused.length, unused.join(' '));
