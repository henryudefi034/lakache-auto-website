// CI ONLY. Local Supabase URL/DB guard. No production credentials or users.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { randomBytes, createHmac } = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');
const cfg = JSON.parse(readFileSync(process.env.CRM_LOCAL_STATUS, 'utf8'));
const url = new URL(cfg.API_URL);
const db = new URL(cfg.DB_URL);
assert.equal(url.protocol, 'http:');
assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
assert.ok(['127.0.0.1','localhost'].includes(db.hostname));
assert.equal(url.port,'54321');
assert.equal(db.port,'54322');
const key = cfg.ANON_KEY, serviceKey = cfg.SERVICE_ROLE_KEY;
assert.ok(key && serviceKey);
const client = k => createClient(url.origin, k, { auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false } });
const admin = client(serviceKey), staff = client(key), other = client(key), anon = client(key);
function ok(r, description){ if(r.error) throw Error(description + ': ' + (r.error.code || r.error.name || 'unknown error')); return r.data; }
function otp(secret){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits=0, value=0; const bytes=[];
  for(const c of secret.toUpperCase().replace(/=+$/,'')){ const n=alphabet.indexOf(c); assert.ok(n>=0); value=(value<<5)|n; bits+=5; if(bits>=8){bytes.push((value >>> (bits-8))&255);bits-=8;} }
  const counter=Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const h=createHmac('sha1',Buffer.from(bytes)).update(counter).digest(), offset=h[19]&15;
  return String((h.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
async function authenticate(c, email, password){
  const created=ok(await admin.auth.admin.createUser({email,password,email_confirm:true}),'create synthetic account');
  ok(await c.auth.signInWithPassword({email,password}),'sign in');
  return created.user.id;
}
async function mfa(c){
  const f=ok(await c.auth.mfa.enroll({factorType:'totp',friendlyName:'Synthetic CI factor'}),'enroll');
  // Avoid the 30-second TOTP boundary.
  if(Date.now()%30000>26000) await new Promise(r=>setTimeout(r,4500));
  const challenge=ok(await c.auth.mfa.challenge({factorId:f.id}),'challenge');
  ok(await c.auth.mfa.verify({factorId:f.id,challengeId:challenge.id,code:otp(f.totp.secret)}),'verify');
}
async function main(){
  const password='Synthetic-ci-'+randomBytes(20).toString('hex');
  const id=await authenticate(staff,'staff@crm.example.test',password);
  await authenticate(other,'other@crm.example.test',password);
  assert.match(id,/^[0-9a-f-]{36}$/i);
  execFileSync('psql',[cfg.DB_URL,'-X','-v','ON_ERROR_STOP=1','-c', "insert into public.crm_admins(user_id) values ('"+id+"')"],{stdio:'pipe'});
  assert.equal(ok(await staff.rpc('crm_acquisition_staff'),'aal1'),false);
  assert.equal(ok(await other.rpc('crm_acquisition_staff'),'nonmember aal1'),false);
  await mfa(other);
  assert.equal(ok(await other.rpc('crm_acquisition_staff'),'nonmember aal2'),false);
  await mfa(staff);
  assert.equal(ok(await staff.rpc('crm_acquisition_staff'),'member aal2'),true);
  assert.ok((await anon.from('crm_acquisition_requests').select('*')).error,'anonymous direct read denied');
  const buyer=ok(await staff.from('crm_buyers').insert({full_name:'Synthetic Highlander prospect'}).select('id').single(),'create buyer');
  const inquiry=ok(await staff.from('crm_inquiries').insert({buyer_id:buyer.id,source:'manual',status:'qualifying'}).select('id').single(),'create inquiry');
  const x=await other.from('crm_acquisition_requests').insert({inquiry_id:inquiry.id});
  assert.ok(x.error,'non-member AAL2 direct write denied');
  ok(await staff.from('crm_acquisition_requests').insert({inquiry_id:inquiry.id,preferred_make:'Toyota',preferred_model:'Highlander'}),'create request');
  const candidate=ok(await staff.from('crm_acquisition_candidates').insert({inquiry_id:inquiry.id,vehicle:'Synthetic 2024 Highlander',source:'Dealership',listing_url:'https://example.test/private',title_status:'Unknown',condition_summary:'Synthetic',acquisition_estimate:10000,private_note:'PRIVATE_SENTINEL'}).select('id').single(),'create candidate');
  const draft=ok(await staff.from('crm_acquisition_quote_drafts').insert({inquiry_id:inquiry.id,candidate_id:candidate.id,vehicle:'Synthetic 2024 Highlander',vin:'',purchase_usd:10000,auction_usd:500,inland_usd:200,service_usd:1500,shipping_usd:1300,other_usd:0}).select('id').single(),'save quote estimate');
  const args={p_source:draft.id,p_inquiry:inquiry.id,p_buyer:buyer.id,p_candidate:candidate.id};
  for(const caller of [anon,other])assert.ok((await caller.rpc('crm_acquisition_prepare_quote',args)).error,'reservation denied');
  const number=ok(await staff.rpc('crm_acquisition_prepare_quote',args),'reserve quote number');
  assert.match(number,/^LAQ-[0-9]{4}-[A-F0-9]{16}$/);
  assert.equal(ok(await staff.rpc('crm_acquisition_prepare_quote',args),'retry reservation'),number);
  assert.ok((await staff.rpc('crm_acquisition_prepare_quote',{...args,p_buyer:inquiry.id})).error,'wrong buyer rejected');
  const snapshots=ok(await staff.from('crm_acquisition_numbered_quotes').select('id,quote_number,lakache_total_usd').eq('source_estimate_id',draft.id),'read reservations');
  assert.equal(snapshots.length,1);assert.equal(Number(snapshots[0].lakache_total_usd),13500);
  assert.equal(ok(await staff.from('crm_acquisition_quote_issuances').select('quote_id').eq('quote_id',snapshots[0].id),'read issuance').length,0);
  const token=randomBytes(32).toString('hex');
  const share=ok(await staff.rpc('crm_acquisition_share',{p_inquiry:inquiry.id,p_candidates:[candidate.id],p_token:token}),'release recommendation');
  for(const browser of [anon,staff]){
    assert.ok((await browser.rpc('crm_acquisition_review',{p_token:token})).error,'direct read denied');
    assert.ok((await browser.rpc('crm_acquisition_respond',{p_token:token,p_candidate:candidate.id,p_response:'interested',p_message:''})).error,'direct response denied');
    assert.ok((await browser.rpc('crm_acquisition_gateway',{p_action:'review',p_token:token})).error,'gateway denied');
  }
  // Same handler and real PostgREST transport as the Edge Function entry point.
  // This tests the HTTP request/response contract without a deployed Deno runtime.
  const {createRecommendationHandler,createGatewayClient}=await import('../supabase/functions/crm-recommendations/handler.mjs');
  const origin='https://crm-preview.example.test';
  const handler=createRecommendationHandler({enabled:true,origin,runGateway:createGatewayClient(url.origin,serviceKey)});
  const call=(body,requestOrigin=origin)=>handler(new Request(url.origin+'/functions/v1/crm-recommendations',{method:'POST',headers:{origin:requestOrigin,'content-type':'application/json'},body:JSON.stringify(body)}));
  assert.equal((await call({p_action:'review',p_token:token},'https://unapproved.example.test')).status,404);
  assert.equal((await call({p_action:'review',p_token:'bad'})).status,400);
  const response=await call({p_action:'review',p_token:token});
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.equal(response.headers.get('access-control-allow-origin'),origin);
  const data=await response.json();
  assert.equal(data.candidates.length,1);
  assert.equal(data.candidates[0].id,candidate.id);
  assert.ok(!JSON.stringify(data).includes('PRIVATE_SENTINEL'));
  assert.ok(!Object.hasOwn(data.candidates[0],'listing_url'));
  assert.equal((await call({p_action:'review',p_token:randomBytes(32).toString('hex')})).status,404);
  const submitted=await call({p_action:'respond',p_token:token,p_candidate:candidate.id,p_response:'interested',p_message:'Synthetic feedback'});assert.equal(submitted.status,200);assert.equal(await submitted.json(),true);
  const feedback=ok(await staff.from('crm_acquisition_feedback').select('response').eq('share_id',share),'staff feedback');
  assert.equal(feedback[0].response,'interested');
  assert.equal(ok(await staff.rpc('crm_acquisition_revoke',{p_share:share}),'revoke'),true);
  assert.equal((await call({p_action:'review',p_token:token})).status,404);
  console.log('PASS: disposable Supabase Auth password sign-in, true TOTP AAL2, PostgREST RLS, shared Edge handler/transport, acquisition scope, feedback and revocation.');
}
main().catch(e=>{ console.error(e.message); process.exitCode=1; });
