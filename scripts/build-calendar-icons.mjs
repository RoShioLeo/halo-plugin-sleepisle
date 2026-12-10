// Optional artwork maintenance; ordinary builds use the checked-in PNGs.
// Set SLEEPISLE_RESVG_MODULE to an existing @resvg/resvg-js module directory if needed.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url),{Resvg}=require(process.env.SLEEPISLE_RESVG_MODULE||'@resvg/resvg-js');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const designs=path.join(root,'design/icons');
const icons=fs.readdirSync(designs).filter(name=>/^calendar-[a-z-]+\.svg$/.test(name));
for(const name of icons){
  const source=fs.readFileSync(path.join(designs,name),'utf8');
  fs.writeFileSync(path.join(root,'web/img/misc',name.replace(/\.svg$/,'.png')),new Resvg(source,{fitTo:{mode:'width',value:256}}).render().asPng());
}
console.log(`Generated ${icons.length} calendar icons.`);
