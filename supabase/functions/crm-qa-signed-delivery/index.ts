import {renderPracticePdf} from './document.mjs';
import {renderSignedPracticeV2} from './signed-practice-v2.mjs';
import {validateOwnerArchive} from './owner-email.mjs';
const preview='https://wxaktlpviyzwxhfqsexq.supabase.co';
const resp=(status,message)=>new Response(JSON.stringify({status:message}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async(req)=>{
 if(req.method!=='POST')return resp(405,'method-not-allowed');
 const token=req.headers.get('x-qa-worker-token')||'';
 if(!/^[0-9a-f-]{72}$/.test(token))return resp(403,'unavailable');
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),resend=Deno.env.get('RESEND_API_KEY');
 if(url!==preview||!key||!resend){console.warn('QA delivery config presence',JSON.stringify({previewUrlMatches:url===preview,serviceKeyPresent:!!key,resendKeyPresent:!!resend}));return resp(503,'not-configured');}
 async function rpc(name,args){
  const r=await fetch(preview+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({...args,p_token:token}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('rpc rejected');return await r.json();
 }
 let job,ownerCopy=false;
 try{job=await rpc('crm_qa_claim_signed_email',{});if(!job){job=await rpc('crm_qa_claim_signed_owner_email',{});ownerCopy=!!job;}}catch{return resp(403,'unavailable');}
 if(!job)return resp(200,'no-queued-email');
 const receipt=job.receipt_id;
 let state='failed',provider=null;
 try{
  if(job.snapshot.receipt_id!==receipt)throw Error('receipt mismatch');
  let base64:string;
  if(ownerCopy){
   base64=await validateOwnerArchive(job,crypto.subtle);
  }else{
   const v2=job.snapshot.document_version==='qa-agreement-rehearsal-v2';
   if(v2?job.recipient!==job.snapshot.customer_email:job.recipient!=='henryu@lakacheautos.com')throw Error('recipient mismatch');
   const pdf=v2?renderSignedPracticeV2(job.snapshot,job.recipient):renderPracticePdf(job.snapshot);
   const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',pdf));
   const hash=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
   base64=btoa(String.fromCharCode(...pdf));
   const archived=await rpc('crm_qa_archive_signed_email',{p_receipt:receipt,p_pdf:base64,p_hash:hash});
   if(archived!==true)throw Error('archive rejected');
  }
  state='unknown'; // a lost response must never trigger automatic duplicate delivery
  const sent=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+resend,'Content-Type':'application/json','Idempotency-Key':'lakache-qa-signed/'+receipt+(ownerCopy?'/owner':'')},body:JSON.stringify({
   from:'Lakache Auto CRM <notifications@lakacheautos.com>',
   to:[job.recipient],
   subject:'[STAGING TEST] Lakache Auto signed practice package'+(ownerCopy?' - Lakache Auto copy':job.recipient!=='henryu@lakacheautos.com'?' - Customer copy':''),
   text:(ownerCopy?'Lakache Auto archival copy of the recorded non-binding customer practice signature. ':'Your non-binding practice signature has been recorded. ')+'Attached is the exact reviewed QA quotation and practice signature receipt. No real agreement has been signed; no payment or purchase is authorized.',
   attachments:[{filename:job.snapshot.quote_number+'-QA-practice-package.pdf',content:base64}]
  }),signal:AbortSignal.timeout(20000)});
  if(sent.ok){const data=await sent.json();if(typeof data.id==='string'&&data.id.length<=200){provider=data.id;state='accepted';}}
  else if(sent.status>=400&&sent.status<500&&sent.status!==429&&sent.status!==409)state='failed';
 }catch{/* Do not leak document or credentials; preserve unknown provider outcome. */}
 try{if(await rpc(ownerCopy?'crm_qa_finish_signed_owner_email':'crm_qa_finish_signed_email',{p_receipt:receipt,p_state:state,p_provider:provider})!==true)return resp(500,'manual-reconciliation-required');}catch{return resp(500,'manual-reconciliation-required');}
 return resp(state==='accepted'?200:503,state);
});
