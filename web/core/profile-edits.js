export function mergeProfileEdits(base,edited,current){
  if(!base||!current)return structuredClone(edited);
  const merged=structuredClone(current);
  for(const [key,value]of Object.entries(edited)){
    if((key==='observedFrequency'||key==='carry')&&edited.speciesId!==base.speciesId&&current.speciesId===base.speciesId){
      // A concurrent correction on the old form must not be attached to its evolution.
      merged[key]=value;
    }else if(key==='subskills'||key==='ingredients'){
      merged[key]=value.map((item,i)=>item===base[key][i]?current[key][i]:item);
    }else if(JSON.stringify(value)!==JSON.stringify(base[key])){
      merged[key]=structuredClone(value);
    }
  }
  return merged;
}
