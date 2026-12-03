import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,close} from './helpers.mjs';
import {goPlusProduction} from '../web/core/go-plus.js';
import {forecastTeam,evaluateTeam,recommendTeams} from '../web/core/team.js';
import {initialState,validateState} from '../web/core/storage.js';
import {currentForecast} from '../web/core/week.js';

test('GO Plus+ uses level milestones and fixed helping speed without ordinary energy or team multipliers',()=>{
  const expected=new Map([[1,4800],[4,4440],[5,4380],[17,3660],[18,3600],[19,3570],[20,3540]]);
  for(const [level,frequency]of expected){const report=goPlusProduction(catalog,{goPlusEnabled:true,goPlusLevel:level});assert.equal(report.frequency,frequency);assert.equal(report.carry,7+Math.ceil(level/2));}
  const at=level=>goPlusProduction(catalog,{goPlusEnabled:true,goPlusLevel:level});
  assert.deepEqual(at(2).ingredients,{});assert.ok(at(3).ingredients.apple);assert.equal(at(8).ingredients.cacao,undefined);assert.ok(at(9).ingredients.cacao);
  assert.equal(at(18).ingredients.honey,undefined);assert.ok(at(19).ingredients.honey);assert.ok(at(13).ingredients.apple>at(12).ingredients.apple);assert.ok(at(17).ingredients.cacao>at(16).ingredients.cacao);
  const base=at(20),boosted=goPlusProduction(catalog,{goPlusEnabled:true,goPlusLevel:20,goodCamp:true,energyMultiplier:2.2,expert:{mainBerry:'grepa',mainSpeed:.8,carry:10,bonus:'ingredient'}});
  assert.deepEqual(boosted,base);close(assert,base.ingredients.apple/base.ingredients.cacao,2);close(assert,base.ingredients.honey/base.ingredients.cacao,.75);
});
test('capacity limits both berries and ingredients without sneaky snacking, and favorites boost only berry strength',()=>{
  const base=goPlusProduction(catalog,{goPlusEnabled:true,goPlusLevel:20,collectionHours:3}),rare=goPlusProduction(catalog,{goPlusEnabled:true,goPlusLevel:20,collectionHours:12});
  assert.ok(rare.berries<base.berries);assert.ok(rare.ingredients.apple<base.ingredients.apple);
  const favorite=goPlusProduction(catalog,{goPlusEnabled:true,goPlusLevel:20,favorites:['grepa']});
  close(assert,favorite.berryEnergy,base.berryEnergy*2);assert.deepEqual(favorite.ingredients,base.ingredients);
  assert.equal(goPlusProduction(catalog,{}),null);
});
test('the extra helper adds supply and energy once while keeping five ordinary members and their skills unchanged',()=>{
  const members=['9','51','20','157','6'].map(id=>profile(id)),settings={basePot:51},off=forecastTeam(catalog,members,settings);
  const on=forecastTeam(catalog,members,{...settings,goPlusEnabled:true,goPlusLevel:20});
  assert.equal(on.members.length,5);assert.deepEqual(on.members,off.members);assert.equal(on.skillEnergy,off.skillEnergy);close(assert,on.berryEnergy-off.berryEnergy,on.goPlus.berryEnergy);
  for(const [id,quantity]of Object.entries(on.goPlus.ingredients))close(assert,on.ingredients[id]-(off.ingredients[id]||0),quantity);
  const evaluated=evaluateTeam(catalog,members,{...settings,goPlusEnabled:true,goPlusLevel:20},'curry');assert.equal(evaluated.goPlus.level,20);close(assert,evaluated.totalEnergy,evaluated.berryEnergy+evaluated.skillEnergy+evaluated.cookingEnergy);
  const result=recommendTeams(catalog,{profiles:members,currentTeam:members.map(p=>p.id),settings:{...settings,goPlusEnabled:true,goPlusLevel:20}});
  assert.ok(result.teams.length);assert.ok(result.teams.every(team=>team.ids.length===5&&team.members.length===5&&team.goPlus.level===20));assert.equal(result.baseline.goPlus.level,20);
});
test('settings validate, persist across archives, and a standalone helper can forecast without inventing team slots',()=>{
  const state=initialState();state.settings.goPlusEnabled=true;state.settings.goPlusLevel=19;
  const next=validateState(catalog,state);assert.equal(next.settings.goPlusLevel,19);assert.equal(next.settings.goPlusEnabled,true);
  const forecast=currentForecast(catalog,next);assert.ok(forecast.available);assert.equal(forecast.count,0);assert.equal(forecast.members.length,0);assert.ok(forecast.ingredients.honey);
  for(const level of [0,21,2.5,'20'])assert.throws(()=>validateState(catalog,{...state,settings:{...state.settings,goPlusLevel:level}}));
  assert.throws(()=>validateState(catalog,{...state,settings:{...state.settings,goPlusEnabled:'yes'}}));
});
