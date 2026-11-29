import test from 'node:test';
import assert from 'node:assert/strict';
import { testAiConnection } from '../web/core/ai-test.js';
test('AI tests send only current connection fields and CSRF without saving settings or game data',async()=>{
  const calls=[],result={success:true,model:'gpt-6.1-terra',elapsedMs:200,message:'测试通过'};
  const fetch=async(path,options)=>{calls.push({path,options});return {ok:true,json:async()=>path.endsWith('/csrf')?{token:'fixture',headerName:'X-XSRF-TOKEN'}:result};};
  assert.deepEqual(await testAiConnection('vision',{baseUrl:'https://api.example/v1',model:'gpt-6.1-terra',apiKey:'draft-key',jsonMode:true,enabled:false,profiles:['private']},fetch),result);
  assert.equal(calls.length,2);assert.equal(calls[1].path,'/tools/sleepisle/api/ai/test');assert.equal(calls[1].options.headers['X-XSRF-TOKEN'],'fixture');
  assert.deepEqual(JSON.parse(calls[1].options.body),{kind:'vision',settings:{baseUrl:'https://api.example/v1',model:'gpt-6.1-terra',apiKey:'draft-key',jsonMode:true}});
  calls.length=0;await testAiConnection('calendar',{model:'gpt-6-luna',apiKey:'unused',baseUrl:'unused'},fetch);
  assert.deepEqual(JSON.parse(calls[1].options.body),{kind:'calendar',settings:{model:'gpt-6-luna'}});
});
test('AI tests surface server errors and reject an incomplete success response',async()=>{
  let count=0;
  await assert.rejects(()=>testAiConnection('vision',{},async()=>++count===1?{ok:true,json:async()=>({})}:{ok:false,json:async()=>({message:'HTTP 401：密钥无效'})}),/401/);
  count=0;await assert.rejects(()=>testAiConnection('vision',{},async()=>++count===1?{ok:true,json:async()=>({})}:{ok:true,json:async()=>({success:true})}),/格式/);
});
