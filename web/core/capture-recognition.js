import {normalizeBag,normalizePokemon,normalizeRecipeLevels} from './recognition.js';
import {CAPTURE_LIMITS,SHARE_LIMITS,validateCaptureFiles} from './share-import.js';

const detectedKinds=new Set(['inventory','recipes','pokemon-batch']);

function groupPictures(pictures) {
  validateCaptureFiles(pictures.map(picture=>picture.file),SHARE_LIMITS);
  const groups=[];
  let group,bytes=0;
  for(const picture of pictures){
    if(!group||group.length===CAPTURE_LIMITS.images||bytes+picture.file.size>CAPTURE_LIMITS.totalBytes){
      group=[];groups.push(group);bytes=0;
    }
    group.push(picture);bytes+=picture.file.size;
  }
  return groups;
}

function pokemonRow(catalog,indices,entry,error) {
  const raw=entry?.pokemon??null;
  const row={indices,raw,profile:null,include:false,warnings:[]};
  if(!raw)return {...row,error:error?.message||entry?.warnings?.[0]||'待确认截图归属'};
  try{
    const {profile,warnings}=normalizePokemon(catalog,entry);
    return {...row,profile,warnings,include:true};
  }catch(error){return {...row,error:error.message};}
}

function pokemonRows(catalog,pictures,result,error) {
  const used=new Set();
  const rows=(result?.entries??[]).map(entry=>{
    const indices=entry.imageIndices.map(n=>pictures[n-1].index).sort((a,b)=>a-b);
    indices.forEach(index=>used.add(index));
    return pokemonRow(catalog,indices,entry);
  });
  for(const {index} of pictures)if(!used.has(index))rows.push(pokemonRow(catalog,[index],null,error));
  return rows.sort((a,b)=>a.indices[0]-b.indices[0]);
}

export function regroupPokemonBatch(rows,indices) {
  const chosen=new Set(indices),unchanged=[],changed=[indices];
  for(const row of rows){
    const rest=row.indices.filter(index=>!chosen.has(index));
    if(rest.length===row.indices.length)unchanged.push(row);
    else if(rest.length)changed.push(rest);
  }
  return {unchanged,changed};
}

export async function recognizePokemonGroup(catalog,pictures,request) {
  const indices=pictures.map(picture=>picture.index),files=pictures.map(picture=>picture.file);
  try{
    validateCaptureFiles(files);
    const result=await request('pokemon',files);
    const pokemon=Array.isArray(result.pokemon)&&result.pokemon.length===1?result.pokemon[0]:result.pokemon;
    return {...pokemonRow(catalog,indices,{...result,pokemon}),manual:true};
  }catch(error){return {...pokemonRow(catalog,indices,null,error),manual:true};}
}

function mergeResponses(results,field) {
  if(results.length===1)return results[0];
  const values=results.flatMap(result=>result[field]);
  const records=new Map(values.map(item=>[JSON.stringify([item?.name,item?.id,item?.quantity,item?.level]),item]));
  const warnings=[...new Set(results.flatMap(result=>Array.isArray(result.warnings)?result.warnings.map(String):[]))];
  const sameNumber=key=>{
    const numbers=new Set(results.map(result=>result[key]).filter(value=>value!=null&&value!=='').map(Number));
    return numbers.size===1?[...numbers][0]:null;
  };
  return {[field]:[...records.values()],warnings,reportedUsed:sameNumber('reportedUsed'),capacity:sameNumber('capacity')};
}

export async function recognizeCapture(catalog,kind,pictures,{request,progress=()=>{}}) {
  if(kind==='pokemon'){
    const files=pictures.map(picture=>picture.file);
    validateCaptureFiles(files);
    return normalizePokemon(catalog,await request(kind,files));
  }
  let detected=kind==='auto'?null:kind,completed=0,blocked=null;
  const items=[],responses=[];
  for(const group of groupPictures(pictures)){
    let result,error=blocked;
    if(!error)try{result=await request(kind,group.map(picture=>picture.file));}
    catch(failure){
      if(detected!=='pokemon-batch')throw failure;
      error=failure;
      if([401,403,429,503].includes(error.status))blocked=error;
    }
    if(kind==='auto'&&!error){
      if(!detectedKinds.has(result.kind)||detected&&detected!==result.kind)
        throw Object.assign(new Error('无法确定截图类型，请选择类型后重试。'),{code:'capture-kind'});
      detected=result.kind;
    }
    if(detected==='pokemon-batch')items.push(...pokemonRows(catalog,group,result,error));
    else responses.push(result);
    completed+=group.length;progress(completed,pictures.length);
  }
  if(detected==='pokemon-batch')return {kind:detected,items};
  if(detected==='inventory')return normalizeBag(catalog,mergeResponses(responses,'items'));
  return normalizeRecipeLevels(catalog,mergeResponses(responses,'recipes'));
}
