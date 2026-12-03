import {integer} from './catalog.js';
import {berryEnergy} from './math.js';

// Level parameters: nitoyon/pokesleep-tool 660dcbd, Team/MemberProfile.ts.
export function goPlusProduction(catalog,settings={}){
  if(!settings.goPlusEnabled)return null;
  const level=integer(settings.goPlusLevel??1,1,20,'GO Plus+ 友好度');
  const frequency=level<=4?4920-level*120:level<=17?4380-(level-5)*60:3600-(level-18)*30;
  const carry=7+Math.ceil(level/2),berryCount=level<=10?1:2;
  const drops=[];
  if(level>=3)drops.push({id:'apple',quantity:level<=12?1:2,probability:level<=8?1/3:2/9});
  if(level>=9)drops.push({id:'cacao',quantity:level<=16?1:2,probability:1/9});
  if(level>=19)drops.push({id:'honey',quantity:2,probability:1/12});
  const berryProbability=1-drops.reduce((sum,x)=>sum+x.probability,0);
  const perHelp=berryCount*berryProbability+drops.reduce((sum,x)=>sum+x.quantity*x.probability,0);
  const hourlyHelps=3600/frequency,interval=Math.max(.5,Math.min(12,Number(settings.collectionHours)||3));
  const productiveFraction=15.5/24*Math.min(1,carry/(hourlyHelps*interval*perHelp))+8.5/24*Math.min(1,carry/(hourlyHelps*8.5*perHelp));
  const helps=hourlyHelps*24*productiveFraction,berries=helps*berryCount*berryProbability;
  const ingredients=Object.fromEntries(drops.map(x=>[x.id,helps*x.quantity*x.probability]));
  return {level,frequency,carry,productiveFraction,berries,ingredients,
    berryEnergy:berries*berryEnergy(catalog,{berry:'grepa'},level,settings.favorites||[],Number(settings.areaBonus)||0,settings.expert?.bonus==='berry'?2.4:2)};
}
