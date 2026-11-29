// Keep the same one-candidate character conversion used by the recipe adapter.
import fs from 'node:fs';
import crypto from 'node:crypto';
const path='../halo-plugin-glyphlens/dictionary/data/dictionary.json';
const bytes=fs.readFileSync(path),dictionary=JSON.parse(bytes);
const map=Object.fromEntries(Object.entries(dictionary).filter(([key,values])=>key!==values[0]).map(([key,values])=>[key,values[0]]));
fs.writeFileSync('src/main/resources/calendar-character-map.json',JSON.stringify(map)+'\n');
fs.writeFileSync('docs/calendar-character-source.json',JSON.stringify({tool:'GlyphLens',source:'https://github.com/RoShioLeo/halo-plugin-glyphlens/blob/main/dictionary/data/dictionary.json',sha256:crypto.createHash('sha256').update(bytes).digest('hex'),mode:'one2one, first candidate; no phrase expansion',entries:Object.keys(map).length},null,2)+'\n');
for(const name of ['OpenCC-LICENSE.txt','Unicode-LICENSE.txt'])fs.copyFileSync('../halo-plugin-glyphlens/licenses/'+name,'licenses/glyphlens-'+name);
fs.copyFileSync('../halo-plugin-glyphlens/NOTICE.md','licenses/glyphlens-NOTICE.md');
console.log('Calendar GlyphLens snapshot:',Object.keys(map).length,'mappings');
