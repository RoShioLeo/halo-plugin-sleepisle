import { UNLOCKS, INGREDIENT_UNLOCKS, integer, normalizeName } from './catalog.js';
const number = (value,label,max=9999) => {
  if(value==null||value==='')return null;
  return integer(String(value).replace(/[x×,，\s]|個|个/g,''),0,max,label);
};
export function normalizeBag(catalog,raw) {
  const emptyBag=raw.reportedUsed===0||raw.reportedUsed==='0';
  if(!Array.isArray(raw.items)||(!raw.items.length&&!emptyBag)||raw.items.length>100)throw new Error('AI 没有返回可核对的食材记录');
  const items=[],warnings=Array.isArray(raw.warnings)?raw.warnings.map(String).slice(0,30):[];
  let invalid=false;
  for(const input of raw.items) {
    const name=String(input.name||input.id||'').slice(0,100),ingredient=catalog.single('ingredients',name);
    let quantity=null;try{quantity=number(input.quantity,'识别数量');}catch{invalid=true;warnings.push(name+'的数量无法确定');}
    const found=ingredient?items.find(x=>x.id===ingredient.id):null;
    if(found&&(found.quantity===quantity||quantity==null))continue;
    if(found&&found.quantity==null){found.quantity=quantity;continue;}
    if(found){found.conflict=true;warnings.push(name+'数量不一致，请核对');}
    items.push({id:ingredient?.id||null,rawName:name,quantity,conflict:Boolean(found)});
    if(!ingredient)warnings.push('无法匹配食材：'+name);
  }
  let reportedUsed=null,capacity=null;
  try{reportedUsed=number(raw.reportedUsed,'背包已持有数量',20000);capacity=number(raw.capacity,'背包容量',20000);}catch{invalid=true;warnings.push('背包总数或容量需要核对');}
  let sum=items.reduce((a,x)=>a+(x.quantity||0),0);
  const missing=items.filter(x=>x.quantity==null);
  if(raw.complete===true&&!invalid&&missing.length===1&&reportedUsed!=null&&
    (capacity==null||capacity>=reportedUsed)&&items.every(x=>x.id&&!x.conflict)){
    const remainder=reportedUsed-sum;
    if(remainder>0&&remainder<=9999){
      Object.assign(missing[0],{quantity:remainder,inferred:true});
      sum=reportedUsed;
    }
  }
  if(reportedUsed!==null&&sum!==reportedUsed)warnings.push('可见食材合计 '+sum+'，背包显示 '+reportedUsed+'。请检查有无遗漏');
  return {kind:'inventory',items,reportedUsed,capacity,sum,warnings};
}
export function confirmedBagItems(catalog,rows) {
  const selected=rows.filter(x=>x.include!==false);
  if(!selected.length)throw new Error('请至少勾选一种食材');
  const seen=new Set();
  return selected.map(item=>{
    if(!catalog.ingredients.has(item.id))throw new Error('请先确认所有食材名称');
    if(seen.has(item.id))throw new Error('同一种食材只保留一条');
    seen.add(item.id);
    if(item.quantity==null||item.quantity==='')throw new Error('数量识别不清，请手动填写');
    return {id:item.id,quantity:integer(item.quantity,0,9999,'食材数量')};
  });
}
export function bagSnapshot(catalog,rows) {
  const items=rows.some(row=>row.include!==false)?confirmedBagItems(catalog,rows):[];
  const selected=new Set(items.map(item=>item.id));
  const keepIds=[...catalog.ingredients.keys()].filter(id=>!selected.has(id));
  return {items,keepIds};
}
export function normalizeRecipeLevels(catalog,raw) {
  if(!Array.isArray(raw.recipes)||!raw.recipes.length||raw.recipes.length>100)throw new Error('AI 没有返回可核对的菜谱等级');
  const items=[],warnings=Array.isArray(raw.warnings)?raw.warnings.map(String).slice(0,30):[];
  for(const input of raw.recipes){
    const name=String(input?.name||input?.id||'').trim().slice(0,100);
    if(!name){warnings.push('已跳过未显示菜名的记录');continue;}
    const recipe=catalog.single('recipes',name);
    let level=null;
    if(input.level!=null&&input.level!==''){
      try{level=integer(String(input.level).replace(/^(?:lv\.?\s*|等级\s*|等級\s*)/i,''),1,70,'菜谱等级');}catch{}
    }
    if(level==null)warnings.push(name+'的等级需核对');
    const existing=recipe?items.filter(x=>x.id===recipe.id):[];
    if(existing.some(x=>x.level===level))continue;
    if(existing.length){existing.forEach(x=>x.conflict=true);warnings.push(name+'等级不一致，请核对');}
    items.push({id:recipe?.id||null,rawName:name,level,conflict:Boolean(existing.length)});
    if(!recipe)warnings.push('无法匹配菜谱：'+name);
  }
  if(!items.length)throw new Error('请上传菜谱名称可见的截图');
  return {kind:'recipes',items,warnings};
}
export function confirmedRecipeLevels(catalog,rows) {
  const selected=rows.filter(x=>x.include!==false),seen=new Set();
  if(!selected.length)throw new Error('请至少选中一道菜谱');
  return selected.map(item=>{
    if(!catalog.recipes.has(item.id))throw new Error('请先确认所有菜谱名称');
    if(seen.has(item.id))throw new Error('同一道菜谱只保留一条');
    seen.add(item.id);
    if(item.level==null||item.level==='')throw new Error('等级识别不清，请手动填写');
    return {id:item.id,level:integer(item.level,1,70,'菜谱等级')};
  });
}
function recognizedSpecies(catalog,raw,warnings){
  const name=raw.speciesName||raw.name||raw.speciesId;
  if(!name)return null;
  const form=String(raw.form||raw.formName||raw.variant||'').trim();
  const named=catalog.match('pokemon',name);
  const byId=catalog.pokemon.get(String(raw.speciesId));
  // A manual correction passes only the selected catalog ID.
  if(!form&&byId&&!raw.speciesName&&!raw.name)return byId;
  const ordinary=/^(普通|一般|通常|原始|normal|regular|base|standard)(?:形态|形態|的樣子|的样子| form)?$/i.test(form);
  let candidates=named;
  if(form&&!ordinary){
    const baseName=(catalog.pokemon.get(String(name))?.name||String(name)).split(/[（(]/)[0].trim();
    const full=catalog.match('pokemon',baseName+form);
    candidates=full.filter(s=>!named.length||named.some(x=>x===s||x.dex===s.dex&&!x.id.includes('-')));
  }
  if(byId&&byId.id.includes('-')&&candidates.some(s=>s===byId||s.dex===byId.dex&&!s.id.includes('-')))candidates=[byId];
  if(candidates.length!==1)return null;
  const base=candidates[0];
  const explicit=base.id.includes('-')||ordinary;
  const family=[...catalog.pokemon.values()].filter(s=>s.dex===base.dex&&s.available);
  if(family.length<2||!base.available)return base;
  const evidence=[];
  const berry=catalog.single('berries',raw.berryName||raw.berry?.name||raw.berry);
  if(berry)evidence.push(s=>s.berry===berry.id);
  const skill=normalizeName(raw.mainSkillName||raw.mainSkill?.name||raw.mainSkill);
  if(skill)evidence.push(s=>{
    const meta=catalog.data.mainSkills[s.mainSkill];
    return [s.mainSkill,meta?.name,...(meta?.aliases||[])].some(x=>normalizeName(x)===skill);
  });
  for(const item of Array.isArray(raw.ingredients)?raw.ingredients:[]){
    const id=catalog.single('ingredients',item?.name||item?.id)?.id;
    const slot=Number(item?.slot)||INGREDIENT_UNLOCKS.indexOf(Number(item?.unlockLevel))+1;
    if(id&&[1,2,3].includes(slot))evidence.push(s=>s.ingredientOptions[slot-1].some(x=>x.id===id));
  }
  const reliable=evidence.filter(matches=>family.some(matches));
  const options=family.filter(s=>reliable.every(matches=>matches(s)));
  if(explicit)return options.includes(base)?base:null;
  if(options.length===1){
    if(options[0]!==base)warnings.push('根据面板信息匹配为'+options[0].name+'，请核对形态');
    return options[0];
  }
  if(!options.includes(base))return null;
  warnings.push('存在同名形态，请核对头像与形态');
  return base;
}
export function normalizePokemon(catalog,input) {
  const raw=Array.isArray(input.pokemon)?input.pokemon[0]:(input.pokemon||input);
  if(Array.isArray(input.pokemon)&&input.pokemon.length!==1)throw new Error('请按同一只宝可梦分组识别，再分别保存');
  const warnings=Array.isArray(input.warnings)?input.warnings.map(String).slice(0,30):[];
  const species=recognizedSpecies(catalog,raw,warnings);
  if(!species)throw new Error('无法确定种类或形态，请手动选择；AI 识别到：'+String(raw.speciesName||raw.name||'未知').slice(0,80));
  const nature=catalog.single('natures',raw.nature?.name||raw.nature);
  if(!nature)warnings.push('性格未能匹配，请核对');
  const subskills=Array(5).fill(null),ingredients=Array(3).fill(null),subConflicts=new Set(),ingredientConflicts=new Set();
  for(const item of Array.isArray(raw.subskills)?raw.subskills.filter(Boolean):[]) {
    let index=Number(item.slot)-1;
    if(!(index>=0&&index<5))index=UNLOCKS.indexOf(Number(item.unlockLevel));
    const sub=catalog.single('subskills',item.name||item.id);
    if(index<0||index>=5||!sub){warnings.push('副技能或槽位未确认：'+String(item.name||'未知'));continue;}
    if(subConflicts.has(index))continue;
    if(subskills[index]&&subskills[index]!==sub.id){warnings.push('第 '+(index+1)+' 副技能槽存在冲突');subskills[index]=null;subConflicts.add(index);continue;}
    subskills[index]=sub.id;
  }
  for(const item of Array.isArray(raw.ingredients)?raw.ingredients.filter(Boolean):[]) {
    let index=Number(item.slot)-1;
    if(!(index>=0&&index<3))index=INGREDIENT_UNLOCKS.indexOf(Number(item.unlockLevel));
    const ing=catalog.single('ingredients',item.name||item.id);
    if(index<0||index>=3||!ing){warnings.push('食材图标或槽位未确认');continue;}
    const option=species.ingredientOptions[index].find(x=>x.id===ing.id);
    if(!option){warnings.push('第 '+(index+1)+' 食材不在该种类候选中');continue;}
    if(ingredientConflicts.has(index))continue;
    if(ingredients[index]&&ingredients[index]!==ing.id){ingredients[index]=null;ingredientConflicts.add(index);warnings.push('第 '+(index+1)+' 食材槽存在冲突');continue;}
    ingredients[index]=ing.id;
    if(item.quantity!=null&&Number(item.quantity)!==option.count)warnings.push('第 '+(index+1)+' 槽数量与图鉴不一致，确认后采用图鉴数量 '+option.count);
  }
  for(const id of new Set(subskills.filter(Boolean))) {
    const positions=subskills.flatMap((x,i)=>x===id?[i]:[]);
    if(positions.length>1){positions.forEach(i=>subskills[i]=null);warnings.push('副技能重复，请核对槽位');}
  }
  const safeNum=(value,min,max,label)=>{
    if(value==null||value==='')return null;
    try{return integer(value,min,max,label);}catch{warnings.push(label+'需要核对');return null;}
  };
  const profile=catalog.profile({speciesId:species.id,nickname:raw.nickname||'',nature:nature?.id,subskills,ingredients,
    level:safeNum(raw.level,1,100,'实际等级'),skillLevel:safeNum(raw.mainSkillLevel,1,8,'主技能等级'),
    carry:safeNum(raw.carryLimit,1,200,'携带量'),observedFrequency:safeNum(raw.frequencySeconds,1,30000,'帮忙间隔'),
    ribbon:safeNum(raw.ribbon,0,4,'缎带')||0,shiny:raw.shiny===true});
  if(!ingredients.some(Boolean)&&profile.ingredients.some(x=>!x))warnings.push('食材未识别完整，请补齐空缺的食材槽');
  return {kind:'pokemon',profile,warnings};
}
