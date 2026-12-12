import {omitMatchingPanelValues} from './panel.js';
export {UNLOCKS} from './panel.js';
export const INGREDIENT_UNLOCKS = [1, 30, 60];
export const normalizeName = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s·•_\-()（）:：]/g, '');
export const integer = (value, min, max, label) => {
  const n = Number(value);
  if (value === null || value === '' || !Number.isInteger(n) || n < min || n > max) throw new Error(label + '应为 ' + min + '–' + max + ' 的整数');
  return n;
};
export class Catalog {
  constructor(data) {
    const names=data.gameDetails?.recipes||{};
    this.data = {...data,recipes:data.recipes.map(recipe=>({...recipe,...(names[recipe.id]||{}),aliases:[recipe.name,names[recipe.id]?.traditional].filter(Boolean)}))};
    for (const key of ['pokemon','ingredients','natures','subskills','recipes','berries']) {
      this[key] = new Map(this.data[key].map(x => [x.id, x]));
    }
  }
  match(kind, raw) {
    if (!raw) return [];
    if (this[kind].has(String(raw))) return [this[kind].get(String(raw))];
    const n = normalizeName(raw);
    return [...this[kind].values()].filter(x => [x.name,x.key,...(x.aliases||[])].some(a=>normalizeName(a)===n));
  }
  single(kind, raw) { const found=this.match(kind,raw); return found.length===1 ? found[0] : null; }
  profile(input) {
    const species = this.single('pokemon',input.speciesId || input.speciesName);
    if (!species) throw new Error('请确认宝可梦种类与形态');
    const nature = input.nature ? this.single('natures',input.nature) : null;
    if (input.nature && !nature) throw new Error('性格名称无法匹配');
    const subskills = Array.from({length:5},(_,i)=>{
      const raw=input.subskills?.[i];
      if(!raw)return null;
      const sub=this.single('subskills',raw);
      if(!sub)throw new Error('无法匹配第 '+(i+1)+' 个副技能');
      return sub.id;
    });
    const selected=subskills.filter(Boolean);
    if(new Set(selected).size!==selected.length)throw new Error('同一副技能不能重复出现');
    const ingredients=Array.from({length:3},(_,i)=>{
      if(!input.ingredients?.[i])return species.ingredientOptions[i].length===1?species.ingredientOptions[i][0].id:null;
      const ing=this.single('ingredients',input.ingredients[i]);
      if(!ing || !species.ingredientOptions[i].some(x=>x.id===ing.id))throw new Error('第 '+(i+1)+' 食材槽不在该宝可梦候选范围内');
      return ing.id;
    });
    const gender=input.gender||null;
    if(gender!==null&&!['male','female'].includes(gender))throw new Error('性别无效');
    const sleepHours=input.sleepHours==null||input.sleepHours===''?null:Number(input.sleepHours);
    if(sleepHours!==null&&(!Number.isFinite(sleepHours)||sleepHours<0||sleepHours>100000))throw new Error('共同睡眠时间无效');
    if(sleepHours!==null&&sleepHours<([0,200,500,1000,2000][input.ribbon||0]||0))throw new Error('共同睡眠时间低于所选缎带的要求');
    return omitMatchingPanelValues(this,{id:input.id||null,speciesId:species.id,nickname:String(input.nickname||'').trim().slice(0,40),gender,sleepHours,
      nature:nature?.id||null,subskills,ingredients,
      level:input.level==null||input.level===''?null:integer(input.level,1,100,'等级'),
      skillLevel:input.skillLevel==null||input.skillLevel===''?null:integer(input.skillLevel,1,8,'主技能等级'),
      carry:input.carry==null||input.carry===''?null:integer(input.carry,1,200,'携带上限'),
      observedFrequency:input.observedFrequency==null||input.observedFrequency===''?null:integer(input.observedFrequency,1,30000,'帮忙间隔'),
      shiny:Boolean(input.shiny),ribbon:input.ribbon?integer(input.ribbon,0,4,'缎带'):0,eligible:input.eligible!==false,
      notes:String(input.notes||'').slice(0,300)});
  }
  ingredientSlots(profile, level=profile.level) {
    const species=this.pokemon.get(profile.speciesId);
    return species.ingredientOptions.map((options,i)=>({
      slot:i+1,unlock:INGREDIENT_UNLOCKS[i],active:level>=INGREDIENT_UNLOCKS[i],
      ...(options.find(x=>x.id===profile.ingredients[i])||{id:null,count:null})
    }));
  }
}
