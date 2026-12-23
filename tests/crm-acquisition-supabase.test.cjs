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
// Read only messages addressed to the synthetic account from the local Mailpit inbox.
const mailOrigin='http://127.0.0.1:54324';
const subject='Lakache Auto local verification code';
async function getCode(email){
  for(let i=0;i<40;i++){
    const listing=await fetch(mailOrigin+'/api/v1/messages',{redirect:'error',signal:AbortSignal.timeout(5000)});
    if(!listing.ok)throw Error('Local mail inbox unavailable');
    const {messages}=await listing.json();
    const message=(messages||[]).find(m=>m.Subject===subject&&m.To?.some(to=>to.Address===email));
    if(message){
      if(typeof message.ID!=='string'||! /^[A-Za-z0-9_-]+$/.test(message.ID))throw Error('Unexpected local message ID');
      const response=await fetch(mailOrigin+'/api/v1/message/'+encodeURIComponent(message.ID),{redirect:'error',signal:AbortSignal.timeout(5000)});
      if(!response.ok)throw Error('Local mail message unavailable');
      const mail=await response.json();
      if(!mail.To?.some(to=>to.Address===email)||mail.Subject!==subject)throw Error('Unexpected local mail recipient');
      const match=String(mail.HTML||mail.Text||'').match(/Verification code:\s*([0-9]{6,8})(?![0-9])/);
      if(!match)throw Error('Email did not contain the expected one-time code');
      return match[1];
    }
    await new Promise(r=>setTimeout(r,500));
  }
  throw Error('Local delivery did not complete');
}
async function passwordless(c,email){
  const start=ok(await c.auth.signInWithOtp({email,options:{shouldCreateUser:false}}),'request local one-time email code');
  assert.equal(start.session,null);
  const token=await getCode(email);
  // Deliberately incorrect code is different even in the unlikely all-zero case.
  const wrong=token[0]==='0'?'1'+token.slice(1):'0'+token.slice(1);
  assert.ok((await c.auth.verifyOtp({email,token:wrong,type:'email'})).error,'incorrect code must fail');
  const verified=ok(await c.auth.verifyOtp({email,token,type:'email'}),'verify delivered code');
  if(!verified.session||verified.user?.email!==email)throw Error('Email code did not establish the expected identity');
  // Use a separate fresh client to prove the one-time code was consumed.
  if(!(await client(key).auth.verifyOtp({email,token,type:'email'})).error)throw Error('One-time code was reusable');
  return verified.user.id;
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
  const candidate=ok(await staff.from('crm_acquisition_candidates').insert({inquiry_id:inquiry.id,vehicle:'Synthetic 2024 Highlander — QA ONLY',vin:'00000000000000000',source:'Dealership',listing_url:'https://example.test/private',title_status:'Unknown',condition_summary:'Synthetic',acquisition_estimate:10000,private_note:'PRIVATE_SENTINEL'}).select('id').single(),'create candidate');
  const draft=ok(await staff.from('crm_acquisition_quote_drafts').insert({inquiry_id:inquiry.id,candidate_id:candidate.id,vehicle:'Synthetic 2024 Highlander — QA ONLY',vin:'00000000000000000',purchase_usd:10000,auction_usd:500,inland_usd:200,service_usd:1500,shipping_usd:1300,other_usd:0}).select('id').single(),'save quote estimate');
  const args={p_source:draft.id,p_inquiry:inquiry.id,p_buyer:buyer.id,p_candidate:candidate.id};
  for(const caller of [anon,other])assert.ok((await caller.rpc('crm_acquisition_prepare_quote',args)).error,'reservation denied');
  const number=ok(await staff.rpc('crm_acquisition_prepare_quote',args),'reserve quote number');
  assert.match(number,/^LAQ-[0-9]{4}-[A-F0-9]{16}$/);
  assert.equal(ok(await staff.rpc('crm_acquisition_prepare_quote',args),'retry reservation'),number);
  assert.ok((await staff.rpc('crm_acquisition_prepare_quote',{...args,p_buyer:inquiry.id})).error,'wrong buyer rejected');
  const snapshots=ok(await staff.from('crm_acquisition_numbered_quotes').select('id,quote_number,lakache_total_usd').eq('source_estimate_id',draft.id),'read reservations');
  assert.equal(snapshots.length,1);assert.equal(Number(snapshots[0].lakache_total_usd),13500);
  assert.equal(ok(await staff.from('crm_acquisition_quote_issuances').select('quote_id').eq('quote_id',snapshots[0].id),'read issuance').length,0);
  // Recipient-bound quotation access proof. Local fixture only; NOT a public release.
  const recipient=client(key);
  const recipientEmail='recipient@crm.example.test';
  const provisioned=ok(await admin.auth.admin.createUser({email:recipientEmail,email_confirm:true}),'pre-provision synthetic recipient').user;
  const recipientId=await passwordless(recipient,recipientEmail);
  assert.equal(recipientId,provisioned.id,'code must sign in the pre-provisioned identity');
  const unknown=client(key);
  const unknownEmail='not-provisioned@crm.example.test';
  await unknown.auth.signInWithOtp({email:unknownEmail,options:{shouldCreateUser:false}});
  assert.ok(!ok(await admin.auth.admin.listUsers(),'list synthetic accounts').users.some(u=>u.email===unknownEmail),'unknown address must not create a user');
  assert.equal((await unknown.auth.getSession()).data.session,null);
  const unrelated=client(key), unrelatedEmail='another-recipient@crm.example.test';
  const unrelatedUser=ok(await admin.auth.admin.createUser({email:unrelatedEmail,email_confirm:true}),'pre-provision another synthetic recipient').user;
  assert.equal(await passwordless(unrelated,unrelatedEmail),unrelatedUser.id);
  console.log('PASS: actual local one-time email delivery, pre-provisioning, invalid code, consumed code and no automatic account creation.');
  assert.match(recipientId,/^[0-9a-f-]{36}$/i);
  const quoteId=snapshots[0].id;
  assert.match(quoteId,/^[0-9a-f-]{36}$/i);
  const features=[{label:'Synthetic feature',detail:'Not actual equipment'}];
  for(const invalid of [{},[1],[{label:'No description'}],[{label:'A',detail:'B',private:'C'}],[{label:'A',detail:'B'},{label:'a',detail:'C'}]]) {
   assert.ok((await staff.from('crm_acquisition_candidates').update({vehicle_features:invalid}).eq('id',candidate.id)).error,'invalid equipment rejected');
  }
  ok(await staff.from('crm_acquisition_candidates').update({purchase_method:'Auction',vehicle_features:features}).eq('id',candidate.id),'save reviewed equipment');
  const current=ok(await staff.from('crm_acquisition_candidates').select('photos,mileage,mileage_unit,title_status,condition_summary,purchase_method,vehicle_features').eq('id',candidate.id).single(),'read reviewed candidate');
  current.purchase_method='auction_bid';
  assert.deepEqual(current.vehicle_features,features);
  assert.ok((await staff.from('crm_acquisition_customer_quote_snapshots').insert({quote_id:quoteId,vehicle_details:{...current,vehicle_features:[]}})).error,'stale feature list rejected');
  ok(await staff.from('crm_acquisition_customer_quote_snapshots').insert({quote_id:quoteId,vehicle_details:current}),'save reviewed snapshot');
  ok(await staff.from('crm_acquisition_candidates').update({purchase_method:'Buy Now',vehicle_features:[]}).eq('id',candidate.id),'revise candidate');
  const frozen=ok(await staff.from('crm_acquisition_customer_quote_snapshots').select('vehicle_details').eq('quote_id',quoteId).single(),'check frozen equipment');
  assert.deepEqual(frozen.vehicle_details.vehicle_features,features);
  assert.equal(frozen.vehicle_details.purchase_method,'auction_bid');
  const sql=(...args)=>execFileSync('psql',[cfg.DB_URL,'-X','-v','ON_ERROR_STOP=1',...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  sql('-c',"set crm.preview_recipient_access='synthetic-preview-only'",'-f','supabase/preview-only/crm_customer_quote_access.sql');
  sql('-c',"set crm.preview_recipient_access='synthetic-preview-only'",'-f','supabase/preview-only/crm_customer_quote_reviews.sql');
  sql('-c',"set crm.preview_recipient_access='synthetic-preview-only'",'-f','supabase/preview-only/crm_customer_quote_features.sql');
  sql('-c',"set crm.preview_recipient_access='synthetic-preview-only'",'-f','supabase/preview-only/crm_customer_quote_signatures.sql');
  assert.throws(()=>sql('-f','supabase/preview-only/crm_qa_verified_handoff.sql'),'explicit deployment guard required');
  sql('-c',"set crm.preview_recipient_access='synthetic-preview-only'",'-f','supabase/preview-only/crm_qa_verified_handoff.sql');
  assert.throws(()=>sql('-f','supabase/preview-only/crm_qa_verified_recipient_handoff.sql'),'explicit recipient guard required');
  sql('-c',"set crm.preview_recipient_access='synthetic-preview-only'",'-f','supabase/preview-only/crm_qa_verified_recipient_handoff.sql');
  const ref=sql('-At','-c',`insert into public.crm_qa_recipient_quotes
    (recipient_id,quote_id,quote_number,vehicle,vin,mileage,mileage_unit,title_status,condition_summary,photos,
     purchase_usd,auction_usd,service_usd,inland_usd,shipping_usd,other_usd,access_expires_at,purchase_method,vehicle_features)
    select '${recipientId}',q.id,q.quote_number,q.vehicle,q.vin,(s.vehicle_details->>'mileage')::numeric,
     s.vehicle_details->>'mileage_unit',s.vehicle_details->>'title_status',s.vehicle_details->>'condition_summary',
     s.vehicle_details->'photos',q.purchase_usd,q.auction_usd,q.service_usd,q.inland_usd,q.shipping_usd,q.other_usd,now()+interval '10 minutes',s.vehicle_details->>'purchase_method',s.vehicle_details->'vehicle_features'
    from public.crm_acquisition_numbered_quotes q join public.crm_acquisition_customer_quote_snapshots s on s.quote_id=q.id
    where q.id='${quoteId}' returning access_reference`).split(/\r?\n/)[0].trim();
  assert.match(ref,/^[0-9a-f-]{36}$/i);
  // The preview projection must reject non-synthetic data, duplicate grants and excessive lifetimes.
  for (const assignment of ["vehicle='Real customer vehicle'","purchase_usd=-1","purchase_method='invalid'","vehicle_features='{}'","vehicle_features='[1]'","access_expires_at=now()+interval '25 hours'"]){
    assert.throws(()=>sql('-c',`update public.crm_qa_recipient_quotes set ${assignment} where access_reference='${ref}'`));
  }
  assert.throws(()=>sql('-c',`insert into public.crm_qa_recipient_quotes
   (recipient_id,quote_id,quote_number,vehicle,vin,photos,purchase_usd,auction_usd,service_usd,inland_usd,shipping_usd,other_usd,access_expires_at)
   select recipient_id,quote_id,quote_number,vehicle,vin,photos,purchase_usd,auction_usd,service_usd,inland_usd,shipping_usd,other_usd,access_expires_at
   from public.crm_qa_recipient_quotes where access_reference='${ref}'`),'duplicate recipient grant rejected');
  sql('-c',"notify pgrst, 'reload schema'");
  const fields='access_reference,quote_number,vehicle,vin,mileage,mileage_unit,title_status,condition_summary,photos,purchase_method,vehicle_features,purchase_usd,auction_usd,service_usd,inland_usd,shipping_usd,other_usd,total_usd,access_expires_at';
  const get=c=>c.from('crm_qa_recipient_quotes').select(fields).eq('access_reference',ref);
  // Wait for PostgREST schema cache reload (local runner only).
  let assigned;
  for(let i=0;i<10;i++){assigned=await get(recipient);if(!assigned.error)break;await new Promise(r=>setTimeout(r,500))}
  const projection=ok(assigned,'read assigned quotation');
  const lookup=(c,id=quoteId)=>c.rpc('crm_qa_verified_handoff',{p_quote:id});
  for(const c of [anon,other,recipient,unrelated])assert.ok((await lookup(c)).error,'nonstaff handoff denied');
  assert.equal(ok(await lookup(staff),'staff verified handoff')[0].access_reference,ref);
  const recipientLookup=(c,email=recipientEmail)=>c.rpc('crm_qa_verified_recipient_handoff',{p_quote:quoteId,p_email:email});
  for(const c of [anon,other,recipient,unrelated])assert.ok((await recipientLookup(c)).error,'nonstaff recipient handoff denied');
  assert.equal(ok(await recipientLookup(staff),'matched email')[0].access_reference,ref);
  assert.deepEqual(ok(await recipientLookup(staff,unrelatedEmail),'wrong email'),[]);
  assert.deepEqual(ok(await recipientLookup(staff,''),'missing email'),[]);
  assert.deepEqual(ok(await lookup(staff,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'unknown quote'),[]);
  sql('-c',`update public.crm_qa_recipient_quotes set purchase_usd=purchase_usd+1 where access_reference='${ref}'`);
  assert.deepEqual(ok(await lookup(staff),'mismatched projection'),[]);
  sql('-c',`update public.crm_qa_recipient_quotes set purchase_usd=purchase_usd-1 where access_reference='${ref}'`);
  const secondRef=sql('-At','-c',`insert into public.crm_qa_recipient_quotes
   (recipient_id,quote_id,quote_number,vehicle,vin,photos,purchase_usd,auction_usd,service_usd,inland_usd,shipping_usd,other_usd,access_expires_at)
   select '${unrelatedUser.id}',quote_id,quote_number,vehicle,vin,photos,purchase_usd,auction_usd,service_usd,inland_usd,shipping_usd,other_usd,access_expires_at
   from public.crm_qa_recipient_quotes where access_reference='${ref}' returning access_reference`).split(/\r?\n/)[0].trim();
  assert.deepEqual(ok(await lookup(staff),'ambiguous recipient grants'),[]);
  sql('-c',`update public.crm_qa_recipient_quotes set revoked_at=now() where access_reference='${secondRef}'`);
  assert.equal(ok(await lookup(staff),'unique grant restored')[0].access_reference,ref);
  assert.equal(projection.length,1);
  assert.equal(projection[0].quote_number,number);
  assert.equal(projection[0].purchase_method,'auction_bid');
  assert.deepEqual(projection[0].vehicle_features,[{label:'Synthetic feature',detail:'Not actual equipment'}]);
  assert.ok((await recipient.from('crm_qa_recipient_quotes').update({vehicle_features:[]}).eq('access_reference',ref)).error,'customer cannot alter equipment');
  assert.equal(Number(projection[0].total_usd),13500);
  assert.equal(Number(projection[0].purchase_usd)+Number(projection[0].auction_usd)+Number(projection[0].service_usd),12000);
  assert.ok(!JSON.stringify(projection).includes('PRIVATE_SENTINEL'));
  assert.ok(!Object.hasOwn(projection[0],'recipient_id')&&!Object.hasOwn(projection[0],'quote_id'));
  assert.ok((await get(anon)).error,'anonymous quotation access denied');
  for(const unassigned of [other,staff,unrelated])assert.deepEqual(ok(await get(unassigned),'unassigned access'),[]);
  assert.deepEqual(ok(await recipient.from('crm_qa_recipient_quotes').select(fields).eq('access_reference','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'unknown link'),[]);
  assert.ok((await recipient.from('crm_qa_recipient_quotes').select('recipient_id')).error,'recipient identifier forbidden');
  assert.ok((await recipient.from('crm_qa_recipient_quotes').update({access_expires_at:new Date(Date.now()+86400000).toISOString()}).eq('access_reference',ref)).error,'customer cannot extend access');
  assert.ok((await recipient.from('crm_qa_recipient_quotes').insert({access_reference:ref})).error,'customer cannot create a quotation');
  assert.ok((await recipient.from('crm_qa_recipient_quotes').delete().eq('access_reference',ref)).error,'customer cannot delete a quotation');
  assert.deepEqual(ok(await recipient.from('crm_acquisition_numbered_quotes').select('id'),'recipient cannot read internal quote'),[]);
  assert.deepEqual(ok(await recipient.from('crm_acquisition_customer_quote_snapshots').select('quote_id'),'recipient cannot read internal snapshot'),[]);
  // Only the assigned, non-anonymous recipient can record two separate immutable practice steps.
  const qr='crm_qa_quote_reviews', ar='crm_qa_agreement_reviews';
  const reviewGet=(c,t)=>c.from(t).select('access_reference,recorded_at').eq('access_reference',ref);
  const reviewInsert=(c,t,extra={})=>c.from(t).insert({access_reference:ref,...extra});
  const sig='crm_qa_agreement_signatures',signature={signer_name:'QA Test Customer',confirmed:true};
  const sign=(c,extra={})=>reviewInsert(c,sig,{...signature,...extra});
  const signatureRead=c=>c.from(sig).select('receipt_id,signer_name,confirmed,signed_at').eq('access_reference',ref);
  assert.ok((await sign(recipient)).error,'signature before agreement review denied');
  assert.ok((await reviewInsert(recipient,ar)).error,'agreement before quote review denied');
  for(const c of [anon,other,staff,unrelated]) {
    assert.ok((await reviewInsert(c,qr)).error,'unassigned quote review denied');
    assert.ok((await reviewInsert(c,ar)).error,'unassigned agreement review denied');
  }
  assert.ok((await reviewInsert(recipient,qr,{recorded_at:'2000-01-01T00:00:00Z'})).error,'forged timestamp denied');
  ok(await reviewInsert(recipient,qr),'record quote review');
  assert.ok((await reviewInsert(recipient,qr)).error,'duplicate quote review denied');
  assert.ok((await reviewInsert(recipient,ar,{document_version:'forged'})).error,'client cannot choose agreement version');
  ok(await reviewInsert(recipient,ar),'record sample agreement review');
  assert.ok((await reviewInsert(recipient,ar)).error,'duplicate agreement review denied');
  const receipt=ok(await recipient.from(ar).select('recorded_at,document_version,document_text').eq('access_reference',ref).single(),'recorded terms');
  assert.equal(receipt.document_version,'qa-agreement-rehearsal-v1');
  assert.match(receipt.document_text,/not a contract/);
  for(const c of [anon,other,staff,unrelated])assert.ok((await sign(c)).error,'unauthorized signature denied');
  assert.ok((await sign(recipient,{signer_name:'Real name'})).error,'only synthetic name allowed');
  assert.ok((await sign(recipient,{confirmed:false})).error,'consent required');
  assert.ok((await sign(recipient,{signed_at:'2000-01-01T00:00:00Z'})).error,'forged time denied');
  ok(await sign(recipient),'record test signature');
  const signed=ok(await signatureRead(recipient),'read signature receipt');
  assert.equal(signed.length,1);assert.equal(signed[0].signer_name,'QA Test Customer');assert.equal(signed[0].confirmed,true);
  assert.ok((await sign(recipient)).error,'duplicate signature denied');
  assert.deepEqual(ok(await signatureRead(unrelated),'other user signature'),[]);
  assert.ok((await recipient.from(sig).update({confirmed:false}).eq('access_reference',ref)).error);
  assert.ok((await recipient.from(sig).delete().eq('access_reference',ref)).error);


  for(const t of [qr,ar]){
    assert.equal(ok(await reviewGet(recipient,t),'recipient read receipt').length,1);
    assert.deepEqual(ok(await reviewGet(unrelated,t),'other recipient receipt'),[]);
    assert.ok((await reviewGet(anon,t)).error);
    assert.ok((await recipient.from(t).update({recorded_at:'2000-01-01'}).eq('access_reference',ref)).error);
    assert.ok((await recipient.from(t).delete().eq('access_reference',ref)).error);
  }
  sql('-c',`update public.crm_qa_recipient_quotes set access_expires_at=now()-interval '1 second' where access_reference='${ref}'`);
  assert.deepEqual(ok(await lookup(staff),'expired handoff'),[]);
  assert.deepEqual(ok(await recipientLookup(staff),'expired recipient handoff'),[]);
  assert.deepEqual(ok(await get(recipient),'expired link'),[]);
  assert.deepEqual(ok(await signatureRead(recipient),'expired signature'),[]);
  for(const t of [qr,ar]){assert.deepEqual(ok(await reviewGet(recipient,t),'expired receipt'),[]);assert.ok((await reviewInsert(recipient,t)).error);}
  sql('-c',`update public.crm_qa_recipient_quotes set access_expires_at=now()+interval '10 minutes',revoked_at=now() where access_reference='${ref}'`);
  assert.deepEqual(ok(await lookup(staff),'revoked handoff'),[]);
  assert.deepEqual(ok(await recipientLookup(staff),'revoked recipient handoff'),[]);
  assert.deepEqual(ok(await get(recipient),'revoked link'),[]);
  assert.deepEqual(ok(await signatureRead(recipient),'revoked signature'),[]);
  for(const t of [qr,ar]){assert.deepEqual(ok(await reviewGet(recipient,t),'revoked receipt'),[]);assert.ok((await reviewInsert(recipient,t)).error);}
  assert.equal(ok(await staff.from('crm_acquisition_quote_issuances').select('quote_id').eq('quote_id',quoteId),'no issuance').length,0);
  ok(await recipient.auth.signOut({scope:'local'}),'sign out verified recipient');
  assert.equal((await recipient.auth.getSession()).data.session,null);
  assert.ok((await get(recipient)).error,'signed-out recipient cannot read projection');
  console.log('PASS: assigned synthetic quotation access, no anonymous or wrong-recipient reads, restricted fields, no writes, expiry and revocation, no issuance.');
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


