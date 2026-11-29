import { Catalog } from './core/catalog.js';
import { recommendTeams } from './core/team.js';
self.onmessage=event=>{
  try{const {catalog,args}=event.data;self.postMessage({result:recommendTeams(new Catalog(catalog),args)});}
  catch(error){self.postMessage({error:error.message});}
};
