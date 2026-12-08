// Reproduce the checked-in catalog from pinned source files. No credentials are used.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const nitoyon='https://raw.githubusercontent.com/nitoyon/pokesleep-tool/90e612cd33a7230dba2faedb2434555395bb2951/';
const neroli='https://raw.githubusercontent.com/nerolis-lab/nerolis-lab/fe88bbbe96a35c8b97d200704e0a68f3f88ed76a/';
const sources={};
for(const name of ['Berry','MainSkill','Nature'])sources[name+'.ts']=nitoyon+'src/util/'+name+'.ts';
sources['pokemon.json']=nitoyon+'src/data/pokemon.json';
for(const [prefix,locale]of [['zh','zh-CN'],['tw','zh-TW']])for(const name of ['data','pokemons','skills'])sources[prefix+'-'+(name==='pokemons'?'pokemon':name)+'.json']=nitoyon+'src/i18n/'+locale+'/'+name+'.json';
sources['ingredients.ts']=neroli+'common/src/types/ingredient/ingredients.ts';
for(const type of ['curry','salad','dessert'])sources[type+'.ts']=neroli+'common/src/types/recipe/'+type+'.ts';
sources['recipe-utils.ts']=neroli+'common/src/utils/recipe-utils/recipe-utils.ts';
const expected=JSON.parse(fs.readFileSync(path.join(root,'docs/data-inputs.json'),'utf8'));
async function sourceText(url,file) {
  for(let attempt=0;attempt<3;attempt++) {
    try {
      const response=await fetch(url,{signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw new Error('HTTP '+response.status);
      return await response.text();
    }catch(error){
      if(attempt===2)throw new Error(file+': '+error.message,{cause:error});
      await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
    }
  }
}
const fetched=await Promise.allSettled(expected.map(async item=>{
  if(!sources[item.file])throw new Error('Missing source URL: '+item.file);
  const content=(await sourceText(sources[item.file],item.file)).replace(/\r\n/g,'\n').trimEnd()+'\n',sha=crypto.createHash('sha256').update(content).digest('hex');
  if(sha!==item.sha256)throw new Error(item.file+': source checksum differs; inspect before updating the data version');
  return {file:item.file,content};
}));
const failures=fetched.filter(x=>x.status==='rejected');
if(failures.length)throw new AggregateError(failures.map(x=>x.reason),'Pinned data verification failed; no source files were changed');
const files=fetched.map(x=>x.value);
console.log('Verified '+files.length+' pinned source files.');
fs.mkdirSync(path.join(root,'.research'),{recursive:true});
for(const item of files)fs.writeFileSync(path.join(root,'.research',item.file),item.content);
const result=spawnSync(process.execPath,['scripts/build-catalog.mjs'],{cwd:root,stdio:'inherit'});
process.exitCode=result.status??1;
