const preview='https://wxaktlpviyzwxhfqsexq.supabase.co';
const resp=(status:number,message:string)=>new Response(JSON.stringify({status:message}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const kinds:Record<string,string>={email_support:'Email support',question:'Customer question',video_walkthrough:'Video walkthrough requested'};
Deno.serve(async req=>{
 if(req.method!=='POST')return resp(405,'method-not-allowed');
 const token=req.headers.get('x-qa-worker-token')||'';
 if(!/^[0-9a-f-]{72}$/.test(token))return resp(403,'unavailable');
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),resend=Deno.env.get('RESEND_API_KEY');
 if(url!==preview||!key||!resend)return resp(503,'not-configured');
 const rpc=async(name:string,args:Record<string,unknown>)=>{
  const r=await fetch(preview+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({...args,p_token:token}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('rpc rejected');return await r.json();
 };
 let job;try{job=await rpc('crm_qa_claim_support',{});}catch{return resp(403,'unavailable');}
 if(!job)return resp(200,'no-queued-request');
 let state='failed',provider=null;
 try{
  if(job.to!=='sales@lakacheautos.com'||!Object.hasOwn(kinds,job.kind)||!/^LAQ-[A-Z0-9-]{5,80}$/.test(job.quote_number)||!(/^[a-f0-9-]{36}$/.test(job.id)))throw Error('job invalid');
  state='unknown';
  const sent=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+resend,'Content-Type':'application/json','Idempotency-Key':'lakache-qa-support/'+job.id},body:JSON.stringify({from:'Lakache Auto CRM <notifications@lakacheautos.com>',to:['sales@lakacheautos.com'],subject:'[STAGING TEST] '+kinds[job.kind]+' — '+job.quote_number,text:'A synthetic support request was recorded for '+job.quote_number+'.\nRequest reference: '+job.id+'\nSign in with MFA and open Customer messages in the staging CRM: https://crm-preview.lakacheautos.com/crm\nThis is a practice notification, not a real customer request. Message content remains in the CRM.'}),signal:AbortSignal.timeout(20000)});
  if(sent.ok){const data=await sent.json();if(typeof data.id==='string'&&data.id.length<=200){provider=data.id;state='accepted';}}
  else if(sent.status>=400&&sent.status<500&&sent.status!==429&&sent.status!==409)state='failed';
 }catch{/* preserve unknown state on uncertain outcome */ }
 try{if(await rpc('crm_qa_finish_support',{p_id:job.id,p_state:state,p_provider:provider})!==true)return resp(500,'manual-reconciliation-required');}catch{return resp(500,'manual-reconciliation-required');}
 return resp(state==='accepted'?200:503,state);
});
