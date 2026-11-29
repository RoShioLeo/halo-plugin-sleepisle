import {Catalog} from './core/catalog.js';
import {planMeals} from './core/meal-planner.js';
self.onmessage=event=>{
  try{self.postMessage({result:planMeals(new Catalog(event.data.catalog),event.data.args)});}
  catch(error){self.postMessage({error:error.message});}
};
