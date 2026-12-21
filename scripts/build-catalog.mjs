// Data adapter for pinned MIT/Apache sources. Ordinary builds use the checked-in catalog.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
// Hash and parse LF text with exactly one final newline (independent of editor/platform EOF formatting).
const read = name => fs.readFileSync(path.join('.research', name), 'utf8').replace(/\r\n/g,'\n').trimEnd()+'\n';
const cn = JSON.parse(read('zh-data.json')), tw = JSON.parse(read('tw-data.json'));
const names = JSON.parse(read('zh-pokemon.json')).pokemons, twNames = JSON.parse(read('tw-pokemon.json')).pokemons;
const skills = JSON.parse(read('zh-skills.json')).skills, twSkills = JSON.parse(read('tw-skills.json')).skills;
const normalize = s => s.toLowerCase().replace(/alolan/g,'alola').replace(/paldean/g,'paldea').replace(/[^a-z0-9]/g,'');
const imagePaths = JSON.parse(fs.readFileSync('scripts/image-paths.json', 'utf8'));
const imageMap = new Map(imagePaths.filter(p => p.startsWith('pokemon/')).map(p => [normalize(path.basename(p,'.png')), 'img/'+p]));
const recipeImages = new Map(imagePaths.filter(p => p.startsWith('recipe/')).map(p => [normalize(path.basename(p,'.png')), 'img/'+p]));
const toId = s => s === 'nuts' || s === 'Nut' ? 'nut' : s === 'soybean' || s === 'Soybean' ? 'soy' : s.toLowerCase();
const ingredientVars = new Map();
const ingredients = [];
for (const match of read('ingredients.ts').matchAll(/export const (\w+): Ingredient = createIngredient\(\{([\s\S]*?)\}\);/g)) {
  if (match[1] === 'LOCKED_INGREDIENT') continue;
  const body = match[2], name = body.match(/name: '([^']+)'/)[1], id = toId(name);
  const literal = body.match(/value: ([\w.]+)/)[1];
  const energy = literal === 'SLOWPOKE_TAIL_VALUE' ? 342 : Number(literal);
  if (!Number.isFinite(energy)) throw new Error('Unknown energy: '+name);
  const key = id === 'nut' ? 'nuts' : id;
  const longName = body.match(/longName: '([^']+)'/)[1];
  ingredientVars.set(match[1], id);
  ingredients.push({id,name:cn.ingredients[key]||longName,aliases:[tw.ingredients[key],name,longName,key].filter(Boolean),energy,image:'img/ingredient/'+(id==='soy'?'soybean':id)+'.png'});
}
const ingMap = Object.fromEntries(ingredients.map(x=>[x.id,x]));
const berryDefs = {
 normal:['persim','柿仔果',28],fire:['leppa','苹野果',27],water:['oran','橙橙果',31],
 electric:['grepa','萄葡果',25],grass:['durin','金枕果',30],ice:['rawst','莓莓果',32],
 fighting:['cheri','樱子果',27],poison:['chesto','零余果',32],ground:['figy','勿花果',29],
 flying:['pamtre','椰木果',24],psychic:['mago','芒芒果',26],bug:['lum','木子果',24],
 rock:['sitrus','文柚果',30],ghost:['bluk','墨莓果',26],dragon:['yache','番荔果',35],
 dark:['wiki','异奇果',31],steel:['belue','靛莓果',33],fairy:['pecha','桃桃果',26]
};
const traditionalBerries={leppa:'蘋野果',cheri:'櫻子果',chesto:'零餘果',wiki:'異奇果'};
const berries = Object.entries(berryDefs).map(([type,[id,name,base]])=>({
  id,type,name,base,image:'img/berries/'+id+'.png',
  ...(traditionalBerries[id]?{aliases:[traditionalBerries[id]]}:{})
}));
const updated='2026-12-08';
const pokemonAliases={
 'Growlithe (Hisui)':['卡蒂狗（洗翠的样子）','卡蒂狗（洗翠的樣子）','洗翠卡蒂狗','Hisuian Growlithe','Growlithe (Hisuian Form)'],
 'Arcanine (Hisui)':['风速狗（洗翠的样子）','風速狗（洗翠的樣子）','洗翠风速狗','洗翠風速狗','Hisuian Arcanine','Arcanine (Hisuian Form)']
};
const pokemon = JSON.parse(read('pokemon.json')).map(p=>{
  const options = [0,1,2].map(slot=>{
    const possible = p.mythIng || [p.ing1,p.ing2,p.ing3].filter(Boolean);
    return possible.filter(x=>Number(x['c'+(slot+1)])>0).map(x=>({id:toId(x.name),count:x['c'+(slot+1)]}));
  });
  const image = imageMap.get(normalize(p.name)) || '';
  return {id:String(p.id)+(p.form?'-'+normalize(p.form):''),dex:p.id,key:p.name,name:names[p.name]||p.name,
    aliases:[p.name,twNames[p.name],...(pokemonAliases[p.name]||[])].filter(Boolean),form:p.form||'',specialty:p.specialty,
    type:p.type,berry:berryDefs[p.type][0],mainSkill:p.skill,frequency:p.frequency,
    ingredientRate:p.ingRate/100,skillRate:p.skillRate/100,carry:p.carryLimit,
    evolutionCount:Math.max(0,p.evolutionCount),evolutionLeft:p.evolutionLeft,arrival:p.arrival,
    available:p.arrival<=updated&&p.frequency>0&&p.skill!=='unknown',
    ingredientOptions:options,image,shinyImage:imageMap.get(normalize(p.name)+'shiny')||''};
});
const modifiers = ['speed','energy','exp','ingredient','skill'];
const natureGrid = [
 ['Hardy','Lonely','Brave','Adamant','Naughty'],
 ['Bold','Docile','Relaxed','Impish','Lax'],
 ['Timid','Hasty','Serious','Jolly','Naive'],
 ['Modest','Mild','Quiet','Bashful','Rash'],
 ['Calm','Gentle','Sassy','Careful','Quirky']
];
const natures = natureGrid.flatMap((row,i)=>row.map((id,j)=>({
 id,name:cn.natures[id],aliases:[tw.natures[id]],up:i===j?null:modifiers[i],down:i===j?null:modifiers[j],
 speed:i===j?1:i===0?0.9:j===0?1.075:1,
 ingredient:i===j?1:i===3?1.2:j===3?0.8:1,
 skill:i===j?1:i===4?1.2:j===4?0.8:1,
 energy:i===j?1:i===1?1.2:j===1?0.88:1
})));
const subDefs = {
 'Berry Finding S':{berries:1},'Helping Bonus':{helpingBonus:1},
 'Helping Speed S':{speed:0.07},'Helping Speed M':{speed:0.14},
 'Ingredient Finder S':{ingredient:0.18},'Ingredient Finder M':{ingredient:0.36},
 'Skill Trigger S':{skill:0.18},'Skill Trigger M':{skill:0.36},
 'Inventory Up S':{carry:6},'Inventory Up M':{carry:12},'Inventory Up L':{carry:18},
 'Skill Level Up S':{skillLevel:1},'Skill Level Up M':{skillLevel:2},
 'Energy Recovery Bonus':{energyBonus:0.14},'Sleep EXP Bonus':{},'Research EXP Bonus':{},'Dream Shard Bonus':{}
};
const subskills=Object.entries(subDefs).map(([id,effects])=>({id,name:cn.subskill[id],aliases:[tw.subskill[id]],effects}));
const sourceMain = read('MainSkill.ts').split('export function getSkillValue(')[1].split('export function getSkillSubValue(')[0];
const values = {};
for (const m of sourceMain.matchAll(/if\s*\(([^{}]+)\)\s*\{\s*return\s*\[([\d\s.,]+)\]\[\s*skillLevel - 1\s*\];\s*\}/g)) {
  for (const q of m[1].matchAll(/skill === "([^"]+)"/g)) values[q[1]]=m[2].split(',').map(x=>x.trim()).filter(Boolean).map(Number);
}
const mainSkills=Object.fromEntries(Object.entries(skills).filter(([id,v])=>v&&v.name).map(([id,v])=>{
  let kind='special';
  if(id.startsWith('Charge Strength')||id==='Berry Zone (Psystrike)')kind='strength';
  else if(id.startsWith('Energy for Everyone'))kind='teamEnergy';
  else if(id.startsWith('Charge Energy'))kind='selfEnergy';
  else if(id.startsWith('Energizing Cheer'))kind='randomEnergy';
  else if(id.startsWith('Cooking Power-Up'))kind='pot';
  else if(id.startsWith('Ingredient'))kind='ingredients';
  else if(id==='Extra Helpful S')kind='helps';
  else if(id.startsWith('Dream Shard'))kind='shards';
  return [id,{id,name:v.name,aliases:[twSkills[id]?.name].filter(Boolean),kind,values:values[id]||null}];
}));
const recipes=[];
for (const type of ['curry','salad','dessert']) {
  for (const m of read(type+'.ts').matchAll(/export const ([A-Z0-9_]+) = create(?:Curry|Salad|Dessert)\(\{([\s\S]*?)\n\}\);/g)) {
    const b=m[2], field=b.match(/displayName: ([^\n]+),/)[1].trim();
    const name=field.slice(1,-1).replace(/\\'/g,"'").replace(/\\"/g,'"');
    const items=[...b.matchAll(/\{ amount: (\d+), ingredient: ([A-Z0-9_]+) \}/g)].map(x=>({id:ingredientVars.get(x[2]),quantity:Number(x[1])}));
    if(!items.length)continue;
    if(items.some(x=>!x.id))throw new Error('Unmapped ingredient '+m[1]);
    const bonus=Number(b.match(/bonus: ([\d.]+)/)[1]);
    recipes.push({id:m[1],name,type,bonus,ingredients:items,quantity:items.reduce((a,x)=>a+x.quantity,0),
      baseEnergy:Math.round(items.reduce((a,x)=>a+ingMap[x.id].energy*x.quantity,0)*(1+bonus/100)),
      image:recipeImages.get(normalize(m[1]))||null});
  }
}
const recipeLevels={};
for (const m of read('recipe-utils.ts').split('export const recipeLevelBonus:')[1].split('};')[0].matchAll(/(\d+): ([\d.]+)/g))recipeLevels[m[1]]=Number(m[2]);
const inputs=fs.readdirSync('.research').filter(x=>/\.(ts|json)$/.test(x)).sort().map(file=>({file,normalization:'LF; one final newline',sha256:crypto.createHash('sha256').update(read(file)).digest('hex')}));
const catalog={version:updated.replaceAll('-','')+'.1',formulaVersion:'efficiency-1',updated,
 sources:[{repository:'nitoyon/pokesleep-tool',commit:'90e612cd33a7230dba2faedb2434555395bb2951',license:'MIT'},
 {repository:'nerolis-lab/nerolis-lab',commit:'fe88bbbe96a35c8b97d200704e0a68f3f88ed76a',license:'Apache-2.0'}],
 deferredDiscrepancies:['Mankey carry','Combusken frequency','Weavile ingredient rate','Togedemaru skill rate'],
 ingredients,berries,pokemon,natures,subskills,mainSkills,recipes,recipeLevels};
fs.writeFileSync('web/data/catalog.json',JSON.stringify(catalog));
fs.writeFileSync('docs/data-inputs.json',JSON.stringify(inputs,null,2)+'\n');
console.log(JSON.stringify({pokemon:pokemon.length,available:pokemon.filter(x=>x.available).length,ingredients:ingredients.length,recipes:recipes.length,mainSkillValues:Object.keys(values).length}));
