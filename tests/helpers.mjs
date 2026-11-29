import fs from 'node:fs';
import { Catalog } from '../web/core/catalog.js';
export const catalog=new Catalog(JSON.parse(fs.readFileSync(new URL('../web/data/catalog.json',import.meta.url))));
export const example=catalog.profile(JSON.parse(fs.readFileSync(new URL('../web/data/example.json',import.meta.url))));
export function profile(speciesId,overrides={}) {
  const s=catalog.pokemon.get(speciesId);
  return catalog.profile({id:'p-'+speciesId,speciesId,level:40,nature:'Hardy',skillLevel:3,carry:40,
    ingredients:s.ingredientOptions.map(x=>x[0].id),
    subskills:['Helping Speed S','Helping Speed M','Inventory Up L','Skill Trigger M','Ingredient Finder M'],...overrides});
}
export const close=(assert,a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<tolerance,`${a} differs from ${b}`);
export class MemoryStorage {
  values=new Map();
  getItem(key){return this.values.get(key)??null;}
  setItem(key,value){this.values.set(key,String(value));}
}
