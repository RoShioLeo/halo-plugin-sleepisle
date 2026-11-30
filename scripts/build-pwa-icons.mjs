// Raster exports of the existing approved logo; ordinary builds use checked-in PNGs.
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{Resvg}=require(process.env.SLEEPISLE_RESVG_MODULE||'@resvg/resvg-js');
const logo=fs.readFileSync('web/img/sleepisle.svg','utf8');
for(const size of [192,512])fs.writeFileSync('web/img/misc/app-'+size+'.png',new Resvg(logo,{fitTo:{mode:'width',value:size}}).render().asPng());
const maskable='<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#EAF4ED"/>'+logo.replace('<svg ','<svg x="76" y="76" ').replace('width="64" height="64"','width="360" height="360"')+'</svg>';
fs.writeFileSync('web/img/misc/app-maskable.png',new Resvg(maskable).render().asPng());
console.log('Exported install icons from approved SleepIsle logo.');
