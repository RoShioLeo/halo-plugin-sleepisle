// Transport QA only: this server returns hand-labeled fixtures and does not recognize pixels.
import http from 'node:http';
import fs from 'node:fs';
const reference=JSON.parse(fs.readFileSync(new URL('../tests/recognition-reference.json',import.meta.url)));
const pokemon=JSON.parse(fs.readFileSync(new URL('../tests/vision-pokemon.json',import.meta.url)));
const recipes=JSON.parse(fs.readFileSync(new URL('../tests/recipe-levels-reference.json',import.meta.url)));
http.createServer(async(request,response)=>{
  if(request.method!=='POST'||request.url!=='/v1/chat/completions'){response.writeHead(404);response.end();return;}
  if(request.headers.authorization!=='Bearer sleepisle-local-transport-only'){response.writeHead(401);response.end();return;}
  const chunks=[];for await(const chunk of request)chunks.push(chunk);
  const input=JSON.parse(Buffer.concat(chunks));
  const bag=reference.ingredientBag;
  const kind=input.messages[1].content[0].text;
  const output=JSON.stringify(kind.includes('kind=inventory')?
    {kind:'inventory',items:bag.visibleEntries.map(x=>({name:x.rawName,quantity:x.quantity})),reportedUsed:245,capacity:360,warnings:[]}:kind.includes('kind=recipes')?{kind:'recipes',recipes:recipes.visibleEntries.map(x=>({name:x.rawName,level:x.level})),warnings:[]}:pokemon);
  response.writeHead(200,{'Content-Type':'application/json'});response.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:output}}]}));
}).listen(8095,'127.0.0.1',()=>console.log('Local fixture provider at http://127.0.0.1:8095/v1 (transport test, not vision accuracy)'));
