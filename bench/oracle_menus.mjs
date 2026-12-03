// Supply feasible starts for the proof search. Every saved menu is audited again in Python.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const [input,folder,iters='12000']=process.argv.slice(2);
const bytes=fs.readFileSync(input);
if(fs.readFileSync(path.join(folder,'replay.sha256'),'utf8').trim()!==createHash('sha256').update(bytes).digest('hex'))throw Error('回放与求解目录不匹配');
const cases=JSON.parse(bytes);
for(const c of cases){
  const filename=k=>path.join(folder,String(c.id).padStart(2,'0')+'-'+k+'.json');
  const get=k=>fs.existsSync(filename(k))?JSON.parse(fs.readFileSync(filename(k))):null;
  const opt=get('energy');if(opt?.status!=='OPTIMAL'||get('balanced')?.status==='OPTIMAL')continue;
  const floor=Math.ceil(opt.energy*95/100),pm=Number(c.online.even.practice),tm=get('target').target;
  let seed=20261203+c.id;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const choose=a=>a[Math.floor(rand()*a.length)];
  const keys=Object.keys(c.ingredients).filter(k=>c.stock[k]||c.slots.some(s=>s.arrivals[k]));
  const weights=keys.map(k=>c.ingredients[k].energy),budget=keys.map(k=>c.stock[k]||0);
  const slots=c.slots.map(s=>({...s,gain:keys.map(k=>s.arrivals[k]||0),limit:keys.map((k,i)=>Math.max(0,(budget[i]+=s.arrivals[k]||0)-(c.reserved[k]||0)))}));
  const recipes=c.recipes.filter(r=>slots.some(s=>s.capacity>=Object.values(r.main).reduce((a,b)=>a+b,0)&&Object.entries(r.main).every(([k,q])=>s.limit[keys.indexOf(k)]>=q)))
    .map(r=>({...r,m:keys.map(k=>r.main[k]||0)}));
  const K=keys.length,T=slots.length,R=recipes.length;
  for(const r of recipes){
    r.raw=r.m.reduce((n,q,k)=>n+weights[k]*q,0);r.size=r.m.reduce((a,b)=>a+b,0);
    r.conflicts=recipes.filter(s=>s.m.some((q,k)=>q>r.m[k])).map(s=>s.m.map((q,k)=>[k,q]).filter(x=>x[1]));
  }
  const orders=[keys.map((_,i)=>i).sort((a,b)=>weights[b]-weights[a])];
  for(let n=1;n<16;n++){
    const values=weights.map(x=>x*(.5+rand()));orders.push(keys.map((_,i)=>i).sort((a,b)=>values[b]-values[a]));
  }
  const base=keys.map(k=>c.stock[k]||0),hard=keys.map(k=>c.reserved[k]||0);
  const targets=slots.map(s=>recipes.map((r,i)=>i).filter(i=>recipes[i].size<=s.capacity&&recipes[i].m.every((q,k)=>q<=s.limit[k])));
  function replay(g,details=false){
    const reserves=Array(T);let reserve=hard.slice();
    for(let i=T-1;i>=0;i--){
      reserves[i]=reserve;const main=recipes[g.menu[i]].m;
      if(main.some((q,k)=>q+Math.max(0,reserve[k]-hard[k])>slots[i].limit[k]))return;
      reserve=reserve.map((n,k)=>Math.max(hard[k],n+main[k]-slots[i].gain[k]));
    }
    const stock=base.slice(),levels=recipes.map(r=>r.initialLevel),xp=levels.map(l=>c.xp[l]);
    const count=recipes.map(r=>r.history);let e=0,p=0,t=0;const tr=[];
    for(let i=0;i<T;i++){
      const r=recipes[g.menu[i]],id=g.menu[i],lv=levels[id],s=slots[i];
      const use=r.m.slice();
      for(let k=0;k<K;k++)stock[k]+=s.gain[k];
      let room=Math.floor((s.capacity-r.size)*g.fill[i]/4);
      if(!r.size)room=Math.max(1,room);
      for(const k of orders[g.order[i]]){
        if(!room)break;
        let extra=Math.max(0,Math.min(room,stock[k]-reserves[i][k]-use[k]));
        if(!extra)continue;
        for(const conflict of r.conflicts){
          const threshold=conflict.find(pair=>pair[0]===k)?.[1];
          if(threshold&&conflict.every(([j,q])=>j===k||use[j]>=q))extra=Math.min(extra,threshold-1-use[k]);
        }
        if(extra>0){use[k]+=extra;room-=extra;}
      }
      if(!use.some(Boolean)&&stock.some((q,k)=>q>hard[k]))return;
      let energy=r.mainEnergy[lv]-r.raw;
      for(let k=0;k<K;k++){
        if(use[k]>Math.max(0,stock[k]-hard[k]))return;
        stock[k]-=use[k];energy+=use[k]*weights[k];
      }
      e+=energy;
      if(r.size&&lv<70){
        p+=(70-lv)/(1+count[id]++);if(r.id===c.target)t+=energy;
        if(c.levelMode==='dynamic'){xp[id]+=energy;while(levels[id]<70&&xp[id]>=c.xp[levels[id]+1])levels[id]++;}
      }
      if(details)tr.push(energy?[r.id,energy,Object.fromEntries(keys.flatMap((k,j)=>use[j]?[[k,use[j]]]:[]))]:null);
    }
    return {e,p,t,tr};
  }
  const elites=[[],[],[],[]],winners=Array(4).fill(null);
  function insert(g,v){
    if(!v)return;
    const slack=(v.e-floor)/floor;
    const metrics=[v.e/opt.energy,v.p/pm,v.t/tm,v.p/pm+v.t/tm];
    for(let i=0;i<4;i++){
      const value=metrics[i]+(i?Math.min(0,slack)*10:0);
      if((!i||slack>=0)&&(!winners[i]||metrics[i]>winners[i].value))winners[i]={g,value:metrics[i]};
      const a=elites[i];
      if(a.length>=12&&value<=a[a.length-1].value||a.some(x=>x.value===value))continue;
      a.push({g,value});a.sort((u,w)=>w.value-u.value);a.splice(12);
    }
  }
  const seeds=[...Object.values(c.online),opt,...['even','target','practice95','target95','balanced'].map(get)].filter(x=>x?.trace);
  for(const s of seeds){
    const g={menu:s.trace.map(m=>Math.max(0,recipes.findIndex(r=>r.id===m?.[0]))),fill:Array(T).fill(4),order:Array(T).fill(0)};
    insert(g,replay(g));
  }
  if(!elites[0].length)continue;
  for(let n=0;n<Number(iters);n++){
    const parent=choose(choose(elites)).g;
    const g={menu:parent.menu.slice(),fill:parent.fill.slice(),order:parent.order.slice()};
    const changes=1+Math.floor(rand()*rand()*5);
    for(let j=0;j<changes;j++){
      const i=Math.floor(rand()*T),roll=rand();
      if(roll<.42)g.menu[i]=choose(targets[i]);
      else if(roll<.62){const k=Math.floor(rand()*T);[g.menu[i],g.menu[k]]=[g.menu[k],g.menu[i]];if(!targets[i].includes(g.menu[i])||!targets[k].includes(g.menu[k])){g.menu[i]=parent.menu[i];g.menu[k]=parent.menu[k];}}
      else if(roll<.79)g.fill[i]=Math.floor(rand()*5);
      else g.order[i]=Math.floor(rand()*orders.length);
    }
    insert(g,replay(g));
  }
  for(let i=0;i<4;i++)if(winners[i]){
    const v=replay(winners[i].g,true);
    fs.writeFileSync(filename('start'+i),JSON.stringify({trace:v.tr}));
  }
  console.log('menus',c.id,winners.map(x=>x?.value.toFixed(3)).join(' '));
}
