export function calendarTime(value,basis){
  if(typeof value!=='string'||!['local','utc'].includes(basis))return null;
  const match=value.match(basis==='local'?/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/:/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?Z$/);
  if(!match)return null;
  const p=match.slice(1).map(x=>Number(x||0)),[year,month,day,hour,minute,second]=p;
  if(year<2000||year>2100)return null;
  const result=basis==='local'?new Date(year,month-1,day,hour,minute,second):new Date(Date.UTC(year,month-1,day,hour,minute,second));
  const actual=basis==='local'?[result.getFullYear(),result.getMonth()+1,result.getDate(),result.getHours(),result.getMinutes(),result.getSeconds()]:[result.getUTCFullYear(),result.getUTCMonth()+1,result.getUTCDate(),result.getUTCHours(),result.getUTCMinutes(),result.getUTCSeconds()];
  return p.every((x,i)=>x===actual[i])?result.getTime():null;
}
