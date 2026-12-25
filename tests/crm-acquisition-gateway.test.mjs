import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRecommendationHandler} from '../supabase/functions/crm-recommendations/handler.mjs';
const origin='https://crm-preview.example.test', token='a'.repeat(64), candidate='11111111-1111-4111-8111-111111111111';
const req=(body,opts={})=>new Request('https://synthetic.supabase.co/functions/v1/crm-recommendations',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body),...opts});
test('gateway rejects disabled, foreign origin, oversized and invalid requests',async()=>{
 let n=0;const runGateway=async()=>{n++;return {status:200,data:true}};
 const off=createRecommendationHandler({enabled:false,origin,runGateway}), on=createRecommendationHandler({enabled:true,origin,runGateway});
 const valid={p_action:'review',p_token:token};
 assert.equal((await off(req(valid))).status,404);
 assert.equal((await on(req(valid,{headers:{origin:'https://other.example.test','content-type':'application/json'}}))).status,404);
 assert.equal((await on(req({...valid,secret:'x'.repeat(9000)}))).status,413);
 assert.equal((await on(req({...valid,p_token:'bad'}))).status,400);
 assert.equal((await on(req({...valid,private_note:'x'}))).status,400);
 assert.equal((await on(req({p_action:'respond',p_token:token,p_candidate:candidate,p_response:'accepted',p_message:''}))).status,400);
 assert.equal(n,0);
});
test('gateway routes only normalized actions; no cache, proper CORS and quota response',async()=>{
 let body;let result={status:200,data:{candidates:[]}};
 const handler=createRecommendationHandler({enabled:true,origin,runGateway:async b=>{body=b;return result}});
 const r=await handler(req({p_action:'review',p_token:token}));assert.equal(r.status,200);assert.equal(r.headers.get('access-control-allow-origin'),origin);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(body.p_token,token);assert.deepEqual(await r.json(),{candidates:[]});
 result={status:429};const limited=await handler(req({p_action:'respond',p_token:token,p_candidate:candidate,p_response:'interested',p_message:'test'}));assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'60');
 result={status:404};assert.equal((await handler(req({p_action:'review',p_token:token}))).status,404);
});
