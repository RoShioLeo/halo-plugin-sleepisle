import {normalizeName} from './catalog.js';
import {PINYIN} from './pinyin-data.js';

const readings=new Map();
for(const [syllable,chars] of Object.entries(PINYIN)){
  for(const char of chars)readings.set(char,syllable);
}

// Keep each name separate so initials cannot match across unrelated aliases.
export function searchTerms(...values){
  const terms=new Set();
  for(const value of values){
    if(!value)continue;
    const plain=normalizeName(value);
    terms.add(plain);
    if(!/[\u4e00-\u9fff]/u.test(plain))continue;
    const parts=Array.from(plain,char=>readings.get(char)||char);
    terms.add(parts.join(''));
    terms.add(parts.map(part=>part[0]).join(''));
  }
  return [...terms].join('|');
}
