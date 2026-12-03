import {Catalog} from './core/catalog.js';
import {selectSingleMeal} from './core/single-meal.js';
self.onmessage=event=>{
  try{self.postMessage({result:selectSingleMeal(new Catalog(event.data.catalog),event.data.state,event.data.options,event.data.now)});}
  catch(error){self.postMessage({error:error.message});}
};
