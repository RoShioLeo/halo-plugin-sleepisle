import {evolutionComparison} from './core/evolution.js';
import {evolutionEligibility} from './core/evolution-advice.js';
import {mainSkillDetails} from './core/pokemon-details.js';

const varyingMetrics=[
  ['间隔 / 秒',row=>row.frequency],
  ['携带上限',row=>row.carry],
  ['树果能量 / 日',row=>row.report.available?row.report.berryEnergy:null],
  ['食材 / 日',row=>row.ingredients,1],
  ['技能 / 日',row=>row.report.available?row.report.triggers:null,1]
];
const conditionLabels={met:'已满足',missing:'待满足',unknown:'待核对'};

export function createEvolutionView(ctx,{modal,materials,specialtyTag}){
  const {e,image,monImage,help,fmt}=ctx;
  const condition=(item,immediate)=>{
    const status=immediate?item.status:'';
    return '<span class="evolution-gate"'+(status?' data-status="'+status+'" title="'+e(conditionLabels[status])+'"':'')+'>'+e(item.text)+'</span>';
  };
  const conditions=(requirements,immediate,inlineLevel)=>{
    const chips=requirements.conditions.filter(item=>item.kind!=='materials'&&(!inlineLevel||item.kind!=='level'))
      .map(item=>condition(item,immediate)).join('');
    return chips?'<div class="evolution-gates">'+chips+'</div>':'';
  };
  const skill=(catalog,stage)=>{
    const info=mainSkillDetails(catalog,stage.profile);
    return '<div class="evolution-skill">'+image(info.icon,'','')+'<span>'+e(info.name)+'</span>'+help(info.description,'技能效果')+'</div>';
  };
  const appearance=(stage,detail='',branch=false)=>'<div class="evolution-figure">'+
    monImage(stage.profile,branch?'evolution-branch-art':'evolution-stage-art')+
    '<div class="evolution-form"><strong>'+e(stage.species.name)+'</strong>'+detail+'</div></div>';
  const comparison=rows=>{
    const fields=varyingMetrics.filter(([,value])=>new Set(rows.map(value)).size>1);
    if(!fields.length)return '';
    return '<details class="plain evolution-performance"><summary>比较表现</summary><div class="evolution-table"><table><thead><tr><th scope="col">形态</th>'+
      fields.map(([label])=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(row=>'<tr><th scope="row">'+e(row.species.name)+'</th>'+
        fields.map(([,value,digits])=>'<td>'+fmt(value(row),digits)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details>';
  };

  return (catalog,p,settings,branchPick)=>{
    const [current,...targets]=evolutionComparison(catalog,p,settings);
    const confirmed=ctx.evolutionMaterials(),now=new Date(),byParent=new Map();
    const stages=targets.flatMap(stage=>{
      const requirements=evolutionEligibility(catalog,p,stage.species.id,{confirmedTargets:confirmed,now,lastStepOnly:true});
      const {route}=requirements;
      if(p.gender&&route.some(step=>step.gender&&step.gender!==p.gender))return [];
      const parentId=route.at(-1)?.from??p.speciesId;
      const record={...stage,requirements,immediate:route.length===1};
      if(!byParent.has(parentId))byParent.set(parentId,[]);
      byParent.get(parentId).push(record);
      return [record];
    });
    const children=stage=>byParent.get(stage.species.id)||[];
    const hasBranches=[...byParent.values()].some(list=>list.length>1);
    const requirementsView=(stage,shared)=>{
      const {requirements,immediate}=stage;
      const {candy=0,items={}}=shared||{};
      const copy={candy:candy?0:requirements.candy,items:Object.fromEntries(Object.entries(requirements.items||{}).filter(([name])=>!(name in items)))};
      return '<div class="evolution-needs">'+conditions(requirements,immediate,!shared)+
        (requirements.known?materials(catalog,p.speciesId,copy,shared?'':'进化材料'):'')+'</div>'+
        (immediate&&requirements.known?'<label class="checkbox evolution-material-check"><input type="checkbox" data-evolution-materials="'+
          e(stage.species.id)+'" aria-label="'+e(stage.species.name)+'材料已备齐"'+(confirmed.includes(stage.species.id)?' checked':'')+'><span>材料已备齐</span></label>':'');
    };
    const readyBadge=stage=>(branchPick?.tied.some(s=>s.id===stage.species.id)?'<small class="evolution-ready">推荐</small>':'')+
      (stage.immediate&&stage.requirements.ready?'<small class="evolution-ready">可进化</small>':'');
    const lineFrom=start=>{
      const route=[start];
      while(children(route.at(-1)).length===1)route.push(children(route.at(-1))[0]);
      return route;
    };
    const line=(route,origin,shared='')=>'<ol class="evolution-line">'+route.map((stage,index)=>{
      if(stage.current){
        return '<li class="evolution-stage is-current">'+appearance(stage,'<small>Lv.'+(p.level||'—')+'</small>')+shared+'</li>';
      }
      const previous=(route[index-1]||origin)?.species;
      const change=previous&&previous.specialty!==stage.species.specialty?specialtyTag(stage.species):'';
      const newSkill=previous&&previous.mainSkill!==stage.species.mainSkill?skill(catalog,stage):'';
      const level=stage.requirements.conditions.find(item=>item.kind==='level');
      return '<li class="evolution-stage">'+appearance(stage,(level?condition(level,stage.immediate):'')+change+readyBadge(stage))+
        '<div class="evolution-step">'+newSkill+requirementsView(stage)+'</div></li>';
    }).join('')+'</ol>';

    function branch(parent,initialRoute){
      const choices=children(parent);
      if(!choices.length)return initialRoute?line(initialRoute):'';
      const first=choices[0].requirements;
      const shared={
        candy:choices.every(x=>x.requirements.candy===first.candy)?first.candy:0,
        items:Object.fromEntries(Object.entries(first.items||{}).filter(([name,n])=>choices.every(x=>x.requirements.items?.[name]===n)))
      };
      const forms=[parent,...choices].map(x=>x.species);
      const showSkill=new Set(forms.map(x=>x.mainSkill)).size>1;
      const showSpecialty=new Set(forms.map(x=>x.specialty)).size>1;
      const sharedMaterials=materials(catalog,p.speciesId,shared,'共同材料');
      const mergeHeader=initialRoute?.length===1;
      const prefix=initialRoute?line(initialRoute,null,mergeHeader?sharedMaterials:''):'';
      const checkable=choices.some(x=>x.immediate&&x.requirements.known);
      const header='<div class="evolution-labels" aria-hidden="true"><span>进化形态</span>'+
        (showSkill?'<span class="skill-label">主技能</span>':'')+'<span>进化条件</span>'+
        (checkable?'<span class="check-label">备齐</span>':'')+'</div>';
      return prefix+'<div class="evolution-branch"'+(showSkill?' data-skills':'')+(checkable?' data-checks':'')+'>'+
        (mergeHeader?'':sharedMaterials)+header+'<div class="evolution-choices">'+choices.map(choice=>{
          const route=lineFrom(choice);
          return '<article class="evolution-choice"><div class="evolution-row">'+
            appearance(choice,(showSpecialty?specialtyTag(choice.species):'')+readyBadge(choice),true)+
            (showSkill?skill(catalog,choice):'')+requirementsView(choice,shared)+'</div>'+
            (route.length>1?line(route.slice(1),choice):'')+branch(route.at(-1))+'</article>';
        }).join('')+'</div></div>';
    }

    const route=lineFrom(current);
    return modal('evolutionDialog',hasBranches?'进化方向':'进化路线',
      branch(route.at(-1),route)+comparison([current,...stages]),
      '<button type="button" class="primary" data-dialog-close>完成</button>',
      hasBranches?'data-evolution-layout="branch"':'data-evolution-layout="line"');
  };
}
