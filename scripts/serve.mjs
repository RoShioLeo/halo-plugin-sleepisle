// Local page-only preview. Complete account storage and AI run inside Halo.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../web');
const port=Number(process.env.SLEEPISLE_PORT||8094);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((request,response)=>{
  const pathname=new URL(request.url,'http://localhost').pathname;
  if(pathname==='/tools/sleepisle/share-test'&&process.env.SLEEPISLE_SHARE_FIXTURE){
    response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});response.end(fs.readFileSync(process.env.SLEEPISLE_SHARE_FIXTURE));return;
  }
  if(pathname==='/'||pathname==='/tools/sleepisle'){response.writeHead(302,{Location:'/tools/sleepisle/'});response.end();return;}
  if(pathname==='/tools/sleepisle/api/status'){response.writeHead(200,{'Content-Type':'application/json'});response.end(JSON.stringify({enabled:false,configured:false,authenticated:false,administrator:false,canRecognize:false}));return;}
  if(pathname==='/tools/sleepisle/api/archive'){response.writeHead(401,{'Content-Type':'application/json'});response.end(JSON.stringify({message:'本预览使用本机草稿；账号存档请运行 Halo。'}));return;}
  if(pathname==='/tools/sleepisle/api/calendar'&&request.method==='GET'){
    const fixture=process.env.SLEEPISLE_CALENDAR_FIXTURE;
    const value=fixture?JSON.parse(fs.readFileSync(fixture,'utf8')):{schemaVersion:1,enabled:true,status:'ready',events:[]};
    response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify(value));return;
  }
  if(/^\/tools\/sleepisle\/api\/calendar\/[0-9]{8,80}$/.test(pathname)&&request.method==='GET'){
    const fixture=process.env.SLEEPISLE_CALENDAR_ARTICLE_FIXTURE,value=fixture?JSON.parse(fs.readFileSync(fixture,'utf8'))[pathname.split('/').at(-1)]:null;
    response.writeHead(value?200:404,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify(value||{message:'公告暂不可用'}));return;
  }
  if(request.method!=='GET'||!pathname.startsWith('/tools/sleepisle/')){response.writeHead(404);response.end();return;}
  let name;try{name=decodeURIComponent(pathname.slice('/tools/sleepisle/'.length))||'index.html';}catch{response.writeHead(400);response.end();return;}
  const file=path.resolve(root,name);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){response.writeHead(404);response.end();return;}
  response.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  fs.createReadStream(file).pipe(response);
});
server.listen(port,'127.0.0.1',()=>console.log('SleepIsle preview: http://127.0.0.1:'+port+'/tools/sleepisle/'));
