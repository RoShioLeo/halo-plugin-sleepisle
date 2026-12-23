import {EVOLUTION_CANDY_ART,EVOLUTION_ITEM_ART} from './core/evolution-material-data.js';
import {EVOLUTION_TARGETS} from './core/evolution-data.js';
import {chevronRightIcon} from './icons.js';
import {KEEP_LABELS} from './core/growth.js';
import {EVOLUTION_ITEM_NAMES} from './core/evolution-advice.js';

const amount=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:1});
const categories=[
  ['all','全部',()=>true],['near','快突破',x=>x.near],
  ['late','后期强',x=>x.kind==='late'&&!x.done],['done','可以停',x=>x.done]
];
export const growthGroup=(plans,key)=>plans.filter((categories.find(c=>c[0]===key)||categories[0])[2]);
export function keepLabel(plan){
  return plan?'<span class="keep-label" data-keep="'+plan.kind+'">'+KEEP_LABELS[plan.kind]+'</span>':'';
}

export function createGrowthView(ctx){
  const {e,monImage,image,help}=ctx;
  function roster(plans,active,filter){
    const groups=categories.map(([key,label,select])=>{
      const count=plans.filter(select).length;
      return count?'<button type="button" data-growth-filter="'+key+'" aria-pressed="'+(filter===key)+'">'+label+' <small>'+count+'</small></button>':'';
    }).join('');
    const rows=growthGroup(plans,filter).map(x=>{
      const selected=active===x.p.id;
      const task=x.dilution&&!x.target?x.action+' · '+x.focus.name:x.done?'可以先停手':x.kind==='wait'?(x.focus.metric==='berry'?'按树果上阵':x.focus.metric==='ingredient'?'缺'+x.focus.name+'时上阵':'需要'+x.focus.name+'时上阵'):
        x.target?'Lv.'+x.goal+' · '+(x.target.unlock||'适合上阵'):x.action;
      return '<button type="button" class="grow-row" data-growth-id="'+e(x.p.id)+'" aria-pressed="'+selected+'">'+
        monImage(x.p,'grow-portrait')+'<span class="grow-copy"><span><strong>'+e(x.p.nickname||x.source.name)+'</strong><small>Lv.'+(x.p.level||'—')+'</small></span>'+
        '<span class="grow-action">'+e(task)+'</span></span>'+keepLabel(x)+chevronRightIcon+'</button>';
    }).join('');
    return '<div class="grow-roster"><div class="grow-filters" aria-label="培养分类">'+groups+'</div>'+
      '<div class="grow-list">'+rows+'</div></div>';
  }

  function yieldText(plan,point){
    const r=point.report;
    if(!r.available)return e(r.missing[0]);
    if(plan.focus.metric==='all')return Math.round(r.berryEnergy).toLocaleString('zh-CN')+' 树果能量 · '+amount(r.triggers)+' 次技能';
    if(point.output==null)return '进化后改变用途';
    if(plan.focus.metric==='berry')return Math.round(point.output).toLocaleString('zh-CN')+' 能量';
    if(plan.focus.metric==='skill')return amount(point.output)+' 次';
    return amount(point.output)+' 个';
  }
  function budget(plan){
    const cost=plan.expense;
    if(!cost)return '';
    const family=EVOLUTION_CANDY_ART[plan.source.id]||Object.entries(EVOLUTION_CANDY_ART)
      .find(([id])=>EVOLUTION_TARGETS[id]?.includes(plan.source.id))?.[1];
    const candy=family?'img/evolution/'+family[1]+'.png':'img/misc/calendar-growth.png';
    const chip=(src,label,n)=>'<span>'+image(src,label,'')+e(label)+' ×'+amount(n)+'</span>';
    return '<div class="grow-cost">'+(cost.candy?chip(candy,'升级糖果',cost.candy):'')+
      (cost.evolutionCandy?chip(candy,'进化糖果',cost.evolutionCandy):'')+
      (cost.shards?chip('img/mainskill/shards.png','梦之碎片',cost.shards):'')+
      Object.entries(cost.items).map(([id,n])=>chip('img/evolution/'+EVOLUTION_ITEM_ART[id]+'.png',EVOLUTION_ITEM_NAMES[id]||id,n)).join('')+
      help('按当前等级刚升级、只喂普通糖果估算。已有经验、睡眠升级或活动加成会改变实际用量。进化材料按目标等级所用形态计算','培养花费说明')+'</div>';
  }
  function path(plan){
    const max=Math.max(1,...plan.stages.map(x=>x.output||0));
    const rows=plan.stages.map(s=>{
      const label=s.level===plan.goal?'目标':s.level===plan.p.level?'当前':s.level<plan.p.level?'已过':'';
      const slot=plan.focus.metric==='skill'&&s.output!=null&&s.report.available&&Number.isFinite(s.report.effect.amount)?
        ' · 每次 '+amount(s.report.effect.amount):'';
      return '<li'+(s.level===plan.goal?' class="grow-target"':'')+'><span class="grow-step">Lv.'+s.level+
        (label?'<small>'+label+'</small>':'')+'</span><div class="grow-stage"><div><strong>'+e(s.species.name)+'</strong>'+
        '<span>'+yieldText(plan,s)+slot+'</span></div>'+
        (s.output!=null?'<div class="grow-bar"><i style="width:'+Math.round(s.output/max*100)+'%"></i></div>':'')+
        '<small>'+e(s.unlock||'未记录解锁项')+(s.score==null?'':' · '+amount(s.score)+' 分')+'</small></div></li>';
    }).join('');
    const title=plan.focus.metric==='all'?'复合专精':plan.focus.name+(plan.focus.metric==='berry'?'能量':plan.focus.metric==='skill'?'发动':'');
    return '<details class="grow-path"><summary>'+image('img/misc/calendar-growth.png','','game-icon')+
      (plan.expense?'成长与花费':'成长路线')+'<span>'+e(title)+' / 日</span></summary>'+budget(plan)+
      '<ol>'+rows+'</ol><p class="metadata">按各阶段已满足进化条件估算，不含本周加成。'+
      (plan.focus.pattern?'食材组合 '+plan.focus.pattern+'，按目标食材产量比较。':'')+'</p></details>';
  }
  function decision(plan){
    const {advice,goal,target,peer,final,source,gap,focus}=plan;
    const hint=target?.ratio>=.05?help('比较 Lv.'+(goal-1)+' 和 Lv.'+goal+' 的预计日产出，假设已完成对应进化','提升幅度说明'):'';
    const next=goal>plan.p.level?'还差 '+(goal-plan.p.level)+' 级':'';
    const peerLine=peer?.level!=null&&(!plan.dilution||peer.level<plan.dilution.level)?'<div class="grow-peer"><span>'+
      (peer.ahead?'现在':('预计 Lv.'+peer.level+(peer.form.id!==source.id?' 进化后':'')))+' 可超过</span>'+
      monImage(peer.profile,'')+'<span>'+e(peer.profile.nickname||peer.species.name)+' Lv.'+peer.profile.level+'</span>'+
      help('只比较同专精伙伴的'+focus.name+'日收益，按主力目前的等级与普通营地估算，不影响培养排序','同用途对比')+'</div>':'';
    const gapLine=gap?'<div class="grow-peer">'+image(gap.recipe.image,'','')+'<span>'+e(gap.recipe.name)+'</span><span>缺'+
      e(ctx.read().catalog.ingredients.get(gap.id).name)+' ×'+gap.missing+'</span><span>约 '+amount(gap.daily)+' 个 / 日</span></div>':'';
    const branch=advice.branch;
    const form=branch?branch.tied.map(s=>s.name).join('、'):final.id!==source.id?final.name:'';
    const route=form&&(branch||plan.route.length>1)?'<div class="grow-peer"><span>'+(branch?'推荐方向':'进化目标')+'</span>'+monImage({...plan.p,speciesId:branch?.species.id||final.id},'')+
      '<strong>'+e(form)+'</strong>'+(branch?help('同等级分支评分相同时优先比较本周队伍的预计能量。扩锅和随机食材等间接收益未折算。请核对实际进化条件','进化方向说明'):'')+'</div>':'';
    const metric=focus.metric==='berry'?'树果能量':focus.metric==='skill'?(target?.effectChanged?'技能收益':'技能次数'):focus.name;
    const gain=target?.ratio>=.05?metric+' +'+Math.round(target.ratio*100)+'%':
      target?.delta>0&&target.delta===target.output?'每天约 '+amount(target.output)+' 个':'';
    const why=target?.unlock?'<div class="grow-tags"><span>'+e(target.unlock)+'</span>'+
      (gain?'<span>'+e(gain)+'</span>'+hint:'')+'</div>':'<div class="grow-why">'+e(plan.reason)+'</div>';
    const pause=plan.dilution&&target?'<div class="grow-why">先停在 Lv.'+goal+'，开新槽后'+e(focus.name)+'约少 '+Math.round(-plan.dilution.ratio*100)+'%</div>':'';
    return '<section class="grow-decision"><div class="grow-lead">'+keepLabel(plan)+'<strong>'+e(plan.action)+'</strong><small>'+next+'</small></div>'+
      why+pause+'</section><div class="grow-notes">'+route+gapLine+peerLine+'</div>'+path(plan);
  }
  return {roster,decision};
}
