import {Catalog} from './core/catalog.js';
import {selectSingleMeal} from './core/single-meal.js';
import {suggestMealTime} from './core/meal-time.js';
self.onmessage=event=>{
  const plan=event.data.job==='time'?suggestMealTime:selectSingleMeal;
  try{self.postMessage({result:plan(new Catalog(event.data.catalog),event.data.state,event.data.options,event.data.now)});}
  catch(error){self.postMessage({error:error.message});}
};
