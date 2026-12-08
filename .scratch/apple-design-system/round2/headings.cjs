const fs=require('fs'),path=require('path');
function walk(d,out=[]){for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.name==='node_modules'||e.name.startsWith('.'))continue;const p=path.join(d,e.name);if(e.isDirectory())walk(p,out);else out.push(p);}return out;}
for(const f of walk('web')){if(!f.endsWith('.vue'))continue;const t=fs.readFileSync(f,'utf8');
 const tpl=t.match(/<template>([\s\S]*)<\/template>/);if(!tpl)continue;
 for(const m of tpl[1].matchAll(/<h([1-6])([^>]*)>([\s\S]{0,80})/g)){
   const attrs=m[2];const cm=attrs.match(/class="([^"]*)"/);const cls=cm?cm[1]:'';
   const txt=m[3].replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim().slice(0,44);
   console.log('h'+m[1]+' | '+f.split(path.sep).join('/')+' | cls='+cls+' | '+txt);
 }}