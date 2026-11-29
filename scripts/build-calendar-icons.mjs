// Optional artwork maintenance; ordinary builds use the checked-in PNGs.
// Set SLEEPISLE_RESVG_MODULE to an existing @resvg/resvg-js module directory if needed.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url),{Resvg}=require(process.env.SLEEPISLE_RESVG_MODULE||'@resvg/resvg-js');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
for(const name of ['good-sleep','new-moon','skill-week']){
  const source=fs.readFileSync(path.join(root,'design/icons/calendar-'+name+'.svg'),'utf8');
  fs.writeFileSync(path.join(root,'web/img/misc/calendar-'+name+'.png'),new Resvg(source,{fitTo:{mode:'width',value:256}}).render().asPng());
}
console.log('Generated three original calendar pictograms.');
