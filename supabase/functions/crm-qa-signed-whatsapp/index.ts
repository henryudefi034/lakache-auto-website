import {PREVIEW,META_ENDPOINT,payload} from './message.mjs';
const response=(code,status)=>new Response(JSON.stringify({status}),{status:code,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async(req)=>{
 if(req.method!=='POST')return response(405,'method-not-allowed');
 const token=req.headers.get('x-qa-worker-token')||'';
 if(!/^[0-9a-f-]{72}$/.test(token))return response(403,'unavailable');
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),access=Deno.env.get('WHATSAPP_ACCESS_TOKEN');
 if(url!==PREVIEW||!key||!access)return response(503,'not-configured');
 async function rpc(name,args){
  const r=await fetch(PREVIEW+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({...args,p_token:token}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('rpc rejected'); return await r.json();
 }
 let job;
 try{job=await rpc('crm_qa_claim_signed_whatsapp',{});}catch{return response(403,'unavailable');}
 if(!job)return response(200,'no-queued-whatsapp');
 let state='failed',provider=null;
 try{
  const body=payload(job.recipient);
  state='unknown'; // Do not automatically retry an uncertain Meta response.
  const sent=await fetch(META_ENDPOINT,{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  if(sent.ok){const result=await sent.json();const id=result?.messages?.[0]?.id;if(typeof id==='string'&&id.startsWith('wamid.')&&id.length<=250){provider=id;state='accepted';}}
  else if(sent.status>=400&&sent.status<500&&sent.status!==429&&sent.status!==409)state='failed';
 }catch{/* Never log credentials, recipient, or message data. */}
 try{if(await rpc('crm_qa_finish_signed_whatsapp',{p_receipt:job.receipt_id,p_state:state,p_provider:provider})!==true)return response(500,'manual-reconciliation-required');}catch{return response(500,'manual-reconciliation-required');}
 return response(state==='accepted'?200:503,state);
});
