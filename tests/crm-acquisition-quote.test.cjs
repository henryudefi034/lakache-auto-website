const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const path=require('node:path');
const config={acquisitionEnabled:true,quoteDraftEnabled:true,acquisitionOrigin:'https://preview.example.com',url:'https://test.supabase.co',acquisitionProjectUrl:'https://test.supabase.co'};
function load(cfg=config){const window={LAKACHE_CRM_CONFIG:cfg};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','crm-acquisition.js'),'utf8'),{window,TextEncoder,location:{origin:'https://preview.example.com',protocol:'https:'}});return window.LakacheAcquisition}
const calc=load().quoteMath;
const complete={purchase_usd:'4500.25',auction_usd:'500',inland_usd:'250',service_usd:'1000',shipping_usd:'1200',clearing_usd:'800',other_usd:'0',ngn_per_usd:'1500',fx_date:'2026-12-21',fx_source:'Synthetic QA only',budget_ngn:'10000000'};
test('complete costs, exact cents and dated illustrative FX',()=>{const x=calc(complete);assert.equal(x.total,745025n);assert.equal(x.ngn,1117537500n);assert.equal(x.planningTotal,825025n);assert.equal(x.planningNgn,1237537500n);assert.equal(x.remaining,-237537500n)});
test('unknown independent clearing does not block Lakache charges or imply full budget coverage',()=>{const x=calc({...complete,clearing_usd:''});assert.equal(x.subtotal,745025n);assert.equal(x.total,745025n);assert.equal(x.ngn,1117537500n);assert.equal(x.planningTotal,null);assert.equal(x.planningNgn,null);assert.equal(x.remaining,null)});
test('known zero clearing and large outside clearing do not change Lakache charges',()=>{const a=calc({...complete,clearing_usd:'0'}),b=calc({...complete,clearing_usd:'10000'});assert.equal(a.total,b.total);assert.equal(a.planningTotal,a.total);assert.equal(b.planningTotal,b.total+1000000n)});
test('unknown included shipping blocks both complete totals',()=>{const x=calc({...complete,shipping_usd:''});assert.equal(x.total,null);assert.equal(x.planningTotal,null);assert.equal(x.remaining,null)});
test('approved fee tiers include exact lower boundaries and one-cent edge cases',()=>{for(const [p,fee] of [['',null],['0',null],['0.01',100000n],['9999.99',100000n],['10000',150000n],['10000.01',150000n],['19999.99',150000n],['20000',200000n],['29999.99',200000n],['30000',250000n],['39999.99',250000n],['40000',300000n],['49999.99',300000n],['50000',350000n],['100000',600000n]])assert.equal(calc({purchase_usd:p}).fee,fee,p)});
test('fee suggestion depends only on vehicle purchase and does not retroactively change saved fee',()=>{const a=calc({...complete,purchase_usd:'20000',service_usd:'2500'}),b=calc({...complete,purchase_usd:'20000',service_usd:'2500',clearing_usd:'20000',auction_usd:'9999'});assert.equal(a.fee,200000n);assert.equal(b.fee,a.fee);assert.equal(a.total,2445000n)});
test('invalid costs and fx rejected; source and date required for conversion',()=>{for(const x of ['-1','1.001','NaN','Infinity','1e3'])assert.throws(()=>calc({purchase_usd:x}));assert.throws(()=>calc({ngn_per_usd:'0'}));assert.equal(calc({...complete,fx_source:''}).ngn,null)});
test('flag off by default and exact origin/project required',()=>{assert.equal(load({}).quoteDraftEnabled(),false);assert.equal(load({...config,quoteDraftEnabled:false}).quoteDraftEnabled(),false);assert.equal(load({...config,url:'https://prod.supabase.co'}).quoteDraftEnabled(),false);assert.equal(load().quoteDraftEnabled(),true)});

test('customer recommendation explicitly excludes destination clearance',()=>{const page=fs.readFileSync(path.join(__dirname,'..','vehicle-recommendations.html'),'utf8');assert.match(page,/Destination customs duties, taxes, port and clearing charges are excluded from Lakache Auto estimates/);assert.match(page,/Customers arrange and pay their own clearing agent directly/)});

const prepare=load().prepareQuoteWorkingCopy;
const candidate={id:'candidate-qa',vehicle:'2025 Highlander QA',vin:'TESTVINQA00000001'};
const inquiry={id:'inquiry-qa',buyer_id:'buyer-qa',status:'contacted'};
const saved={...complete,id:'draft-qa',candidate_id:candidate.id,inquiry_id:inquiry.id,vehicle:candidate.vehicle,vin:candidate.vin,assumptions:'PRIVATE_MARKER',budget_ngn:'10000000',listing_url:'PRIVATE_URL',referral_compensation:'PRIVATE_REFERRAL',fx_source:'PRIVATE_FX_SOURCE'};
test('working copy is based on saved complete scope and prints only allowlisted fields',()=>{const q=prepare(saved,candidate,inquiry);assert.equal(q.total,'USD 7,450.25');assert.equal(q.lines.length,6);assert.equal(q.fx.amount,'NGN 11,175,375.00');assert.equal(q.fx.rate,'1,500.0000');assert.equal(q.reference,saved.id);const json=JSON.stringify(q);for(const s of ['PRIVATE_MARKER','PRIVATE_URL','PRIVATE_REFERRAL','PRIVATE_FX_SOURCE','clearing','budget_ngn','assumptions','buyer_id'])assert.ok(!json.includes(s),s)});
test('working copy blocks incomplete, mismatched fee, closed and stale estimates',()=>{for(const row of [{...saved,shipping_usd:null},{...saved,service_usd:'1500'},{...saved,purchase_usd:'0'},{...saved,candidate_id:'other'},{...saved,vehicle:'Changed vehicle'}, {...saved,fx_date:'2999-01-01'}])assert.throws(()=>prepare(row,candidate,inquiry));assert.throws(()=>prepare(saved,candidate,{...inquiry,status:'closed'}));assert.throws(()=>prepare(saved,candidate,{...inquiry,buyer_id:null}));});
test('working copy excludes unknown or higher clearing from Lakache total and allows no FX',()=>{const a=prepare({...saved,clearing_usd:null,ngn_per_usd:null,fx_date:null,fx_source:''},candidate,inquiry),b=prepare({...saved,clearing_usd:'9000'},candidate,inquiry);assert.equal(a.total,b.total);assert.equal(a.fx,null)});

const plan=load().planQuotePayments;
test('staged amounts reconcile and sourcing credit is deducted once from acquisition service',()=>{const r={...complete,purchase_usd:'10000',auction_usd:'850',inland_usd:'500',shipping_usd:'1500',service_usd:'1500',other_usd:'0'};const a=plan(r,'0'),b=plan(r,'250');assert.equal(a.total,1435000n);assert.equal(a.stage1,1235000n);assert.equal(b.stage1,1210000n);assert.equal(b.stage2,50000n);assert.equal(b.stage3,150000n);assert.equal(b.sourcingCredit+b.stage1+b.stage2+b.stage3+b.unallocatedOther,b.total);assert.equal(b.remaining,1410000n);assert.equal(plan(r,'100').stage1,1225000n)});
test('payment plan excludes customer clearing and leaves other costs unallocated',()=>{const a=plan({...complete,clearing_usd:'9000',other_usd:'100'},'250'),b=plan({...complete,clearing_usd:null,other_usd:'100'},'250');assert.equal(a.total,b.total);assert.equal(a.unallocatedOther,10000n);assert.equal(a.stage1+a.stage2+a.stage3+a.unallocatedOther,a.remaining)});
test('payment plan blocks unconfirmed amount, excessive credit and incomplete or wrong fee',()=>{for(const v of ['',null,'250.01','-1'])assert.throws(()=>plan(complete,v));assert.throws(()=>plan({...complete,shipping_usd:null},'0'));assert.throws(()=>plan({...complete,service_usd:'1500'},'0'))});

test('transaction dashboard requires explicit opt-in plus existing quote and origin gates',()=>{assert.equal(load(config).transactionDashboardEnabled(),false);assert.equal(load({...config,transactionDashboardEnabled:true}).transactionDashboardEnabled(),true);assert.equal(load({...config,transactionDashboardEnabled:true,quoteDraftEnabled:false}).transactionDashboardEnabled(),false);assert.equal(load({...config,transactionDashboardEnabled:true,url:'https://prod.supabase.co'}).transactionDashboardEnabled(),false)});
test('transaction dashboard scopes every record and does not present reported money as cleared',()=>{const scope={id:'i1',buyer_id:'b1'},same={inquiry_id:'i1',buyer_id:'b1'},foreign={inquiry_id:'i1',buyer_id:'b2'};const rows={quotes:[{...same,id:'q1',quote_number:'Q1',lakache_total_usd:2000},{...same,id:'q2',quote_number:'Q2'},{...foreign,id:'qx',quote_number:'PRIVATE'}],issuances:[{quote_id:'q1',expires_at:'2026-12-21T10:00:00Z'},{quote_id:'qx',expires_at:'2099-01-01'}],agreements:[{id:'a1',quote_id:'q1',signed_at:'2026-12-20'},{id:'ax',quote_id:'qx'}],payments:[{...same,id:'p1',stage:'sourcing',agreement_id:null,amount_usd:250,internal_reference:'QA1'},{...same,id:'p2',stage:'acquisition',agreement_id:'a1',amount_usd:1000},{...same,id:'px',stage:'acquisition',agreement_id:'ax',internal_reference:'PRIVATE'},{...foreign,id:'pf',stage:'sourcing',agreement_id:null,internal_reference:'PRIVATE'}],reviews:[{payment_report_id:'p2',decision:'verified',verified_usd:1000},{payment_report_id:'px',decision:'verified',verified_usd:9000}],cancellations:[{...same,id:'c1',quote_id:'q1',request_reference:'C1'},{...foreign,id:'cx',quote_id:'qx',reason:'PRIVATE'}],assessments:[{cancellation_request_id:'c1',proposed_refund_usd:100},{cancellation_request_id:'c1',proposed_refund_usd:50},{cancellation_request_id:'cx',proposed_refund_usd:999}]};const d=load().transactionRows(rows,scope,Date.parse('2026-12-21T11:00:00Z'));assert.equal(d.quotes.length,2);assert.equal(d.quotes[0].issueState,'Issue window expired');assert.equal(d.quotes[1].issueState,'Prepared — not issued');assert.equal(d.payments.length,2);assert.equal(d.payments[0].reviewState,'Reported — unverified');assert.equal(d.payments[0].reviewedAmount,null);assert.equal(d.payments[1].reviewState,'Verification recorded — reconcile before use');assert.equal(d.cancellations[0].assessments.length,2);assert.ok(!JSON.stringify(d).includes('PRIVATE'));assert.ok(!JSON.stringify(d).includes('999'));});
test('transaction loader refuses changed buyer before financial queries',async()=>{const calls=[];const client={from(table){calls.push(table);return {select(){return this},eq(){return this},maybeSingle(){return Promise.resolve({data:{id:'i',buyer_id:'different'}})}}}};await assert.rejects(()=>load().transactionData(client,{id:'i',buyer_id:'b'}),/buyer changed/);assert.deepEqual(calls,['crm_inquiries'])});

test('transaction loader uses read-only scoped queries and rejects mid-load buyer reassignment',async()=>{const calls=[];let inquiryReads=0;const client={from(table){const filters=[];calls.push({table,filters});return {select(){return this},eq(k,v){filters.push([k,v]);return this},order(){return this},limit(){return Promise.resolve({data:[]})},maybeSingle(){return Promise.resolve({data:{id:'i',buyer_id:++inquiryReads===1?'b':'other'}})}}}};await assert.rejects(()=>load().transactionData(client,{id:'i',buyer_id:'b'}),/buyer changed/);assert.equal(inquiryReads,2);for(const c of calls.filter(x=>x.table!=='crm_inquiries'))assert.deepEqual(c.filters,[['inquiry_id','i'],['buyer_id','b']]);assert.equal(calls.length,5);});

test('number reservation requires explicit preview-only opt-in and uses just scoped RPC arguments',async()=>{
 const enabled=load({...config,transactionDashboardEnabled:true,numberedQuotePreparationEnabled:true});
 const disabled=load({...config,transactionDashboardEnabled:true});
 const calls=[],client={rpc:async(name,args)=>{calls.push([name,args]);return {data:'LAQ-2026-0123456789ABCDEF'}}};
 await assert.rejects(()=>disabled.reserveQuoteNumber(client,saved,candidate,inquiry),/unavailable/i);
 await assert.rejects(()=>enabled.reserveQuoteNumber(client,{...saved,service_usd:'1'},candidate,inquiry),/fee/i);
 assert.equal(calls.length,0);
 assert.equal(await enabled.reserveQuoteNumber(client,saved,candidate,inquiry),'LAQ-2026-0123456789ABCDEF');
 assert.equal(calls[0][0],'crm_acquisition_prepare_quote');
 assert.deepEqual(JSON.parse(JSON.stringify(calls[0][1])),{p_source:saved.id,p_inquiry:inquiry.id,p_buyer:inquiry.buyer_id,p_candidate:candidate.id});
 assert.equal(load({...config,numberedQuotePreparationEnabled:true}).numberedQuotePreparationEnabled(),false);
 assert.equal(load({...config,transactionDashboardEnabled:true,numberedQuotePreparationEnabled:true,url:'https://production.supabase.co'}).numberedQuotePreparationEnabled(),false);
 await assert.rejects(()=>enabled.reserveQuoteNumber({rpc:async()=>({data:'wrong'})},saved,candidate,inquiry),/confirm reservation/);
});

const reviewCfg={...config,transactionDashboardEnabled:true,numberedQuotePreparationEnabled:true,numberedQuoteReviewEnabled:true};
const numbered={id:'quote-qa',quote_number:'LAQ-2026-0123456789ABCDEF',inquiry_id:inquiry.id,buyer_id:inquiry.buyer_id,candidate_id:candidate.id,source_estimate_id:saved.id,vehicle:candidate.vehicle,vin:candidate.vin,purchase_usd:'4500.25',auction_usd:'500',inland_usd:'250',service_usd:'1000',shipping_usd:'1200',other_usd:'0',lakache_total_usd:'7450.25',ngn_per_usd:'1500',fx_date:'2026-12-21',indicative_total_ngn:'11175375',validity_hours:48,prepared_at:'2026-12-21T18:00:00Z',assumptions:'PRIVATE_MARKER',clearing_usd:'9000'};
test('numbered review uses immutable snapshot, exact total, dated conversion and no assumed credit',()=>{
 const q=load(reviewCfg).numberedQuoteReview(numbered,inquiry);
 assert.equal(q.number,numbered.quote_number);assert.equal(q.total,'USD 7,450.25');assert.equal(q.fx.amount,'NGN 11,175,375.00');assert.equal(q.stages[0].amount,'USD 6,000.25');assert.equal(q.stages[1].amount,'USD 250.00');assert.equal(q.stages[2].amount,'USD 1,200.00');assert.equal(q.other,null);
 const s=JSON.stringify(q);for(const x of ['PRIVATE_MARKER','clearing_usd','buyer_id','source_estimate_id'])assert.ok(!s.includes(x));
});
test('numbered review rejects mismatched scope, stored totals, invalid number, fee and FX',()=>{
 const f=load(reviewCfg).numberedQuoteReview;
 for(const row of [{...numbered,buyer_id:'other'},{...numbered,lakache_total_usd:'1'},{...numbered,quote_number:'BAD'},{...numbered,service_usd:'1'},{...numbered,indicative_total_ngn:'1'},{...numbered,validity_hours:24},{...numbered,fx_date:'2099-01-01'},{...numbered,shipping_usd:null}])assert.throws(()=>f(row,inquiry));
 assert.equal(f({...numbered,ngn_per_usd:null,fx_date:null,indicative_total_ngn:null},inquiry).fx,null);
 assert.equal(f({...numbered,other_usd:'100',lakache_total_usd:'7550.25',indicative_total_ngn:'11325375'},inquiry).other,'USD 100.00');
});
test('numbered review loader enforces opt-in, exact scope, issuance and buyer reassignment; does not write',async()=>{
 const calls=[];let reads=0,issued=false,reassign=false,cancel=true;
 const db={from(table){const filters=[];calls.push({table,filters});let data={
 crm_inquiries:{...inquiry,buyer_id:reassign&&table==='crm_inquiries'&&++reads===2?'other':inquiry.buyer_id},crm_acquisition_numbered_quotes:numbered,crm_acquisition_quote_issuances:issued?{quote_id:numbered.id}:null,crm_acquisition_candidates:{...candidate,inquiry_id:inquiry.id},crm_acquisition_quote_drafts:[{id:saved.id}],crm_acquisition_cancellation_requests:cancel?[{id:'cancel'}]:[]
 }[table];return {select(){return this},eq(k,v){filters.push([k,v]);return this},order(){return this},limit(){return this},maybeSingle(){return Promise.resolve({data})},then(resolve,reject){return Promise.resolve({data}).then(resolve,reject)}}}};
 await assert.rejects(()=>load(config).numberedQuoteReviewData(db,inquiry,numbered.id));assert.equal(calls.length,0);
 const api=load(reviewCfg);let r=await api.numberedQuoteReviewData(db,inquiry,numbered.id);
 assert.equal(r.checks.filter(x=>!x.ok).length,1);assert.equal(r.checks.find(x=>!x.ok).problem,'Cancellation request recorded — resolve before issuing');
 assert.deepEqual(calls.find(x=>x.table==='crm_acquisition_numbered_quotes').filters,[['id',numbered.id],['inquiry_id',inquiry.id],['buyer_id',inquiry.buyer_id]]);
 issued=true;await assert.rejects(()=>api.numberedQuoteReviewData(db,inquiry,numbered.id),/already issued/);issued=false;reassign=true;reads=0;await assert.rejects(()=>api.numberedQuoteReviewData(db,inquiry,numbered.id),/buyer changed/i);
});

test('customer quotation preview requires separate opt-in and projects only matching vehicle fields and local JPEGs',()=>{
 const api=load({...reviewCfg,customerQuotePreviewEnabled:true});
 assert.equal(api.customerQuotePreviewEnabled(),true);
 assert.equal(load(reviewCfg).customerQuotePreviewEnabled(),false);
 assert.equal(load({...config,customerQuotePreviewEnabled:true}).customerQuotePreviewEnabled(),false);
 const row={...candidate,inquiry_id:inquiry.id,photos:['data:image/jpeg;base64,AAAA','https://example.test/private','data:image/svg+xml;base64,AAAA','data:image/jpeg;base64,BBBB','data:image/jpeg;base64,CCCC','data:image/jpeg;base64,DDDD'],mileage:4810,mileage_unit:'mi',title_status:'Clean',condition_summary:'Synthetic public condition',private_note:'PRIVATE_MARKER',listing_url:'PRIVATE_URL'};
 const projected=api.customerQuoteVehicle(row,numbered);
 assert.equal(projected.photos.length,3);assert.equal(projected.mileage,'4,810 mi');assert.equal(projected.titleStatus,'Clean');
 assert.ok(!JSON.stringify(projected).includes('PRIVATE'));assert.ok(!JSON.stringify(projected).includes('https:'));
 for(const mismatch of [{...row,id:'other'},{...row,inquiry_id:'other'},{...row,vehicle:'other'},{...row,vin:'other'}])assert.equal(api.customerQuoteVehicle(mismatch,numbered),null);
});


test('verified features are limited, deduplicated and never assumed from trim',()=>{
 const api=load(reviewCfg);
 const result=api.parseVehicleFeatures('Heated seats | Front seats can be warmed\nRear camera | View behind the car',true);
 assert.deepEqual(JSON.parse(JSON.stringify(result)),[{label:'Heated seats',detail:'Front seats can be warmed'},{label:'Rear camera',detail:'View behind the car'}]);
 assert.equal(api.parseVehicleFeatures('',false).length,0);
 for(const invalid of ['No description',' | missing name','name | ','A | x\na | y','A | b | c','a'.repeat(101)+' | test','a | '+'x'.repeat(301)])assert.throws(()=>api.parseVehicleFeatures(invalid,true));
 assert.throws(()=>api.parseVehicleFeatures('A | B',false),/Confirm/);
 assert.throws(()=>api.parseVehicleFeatures(Array.from({length:25},(_,i)=>i+' | B').join('\n'),true),/24/);
 const v=api.customerQuoteVehicle({...candidate,inquiry_id:inquiry.id,purchase_method:'Auction',vehicle_features:[{label:'A',detail:'B',private_note:'PRIVATE'}]},numbered);
 assert.equal(v.purchaseMethod,'auction_bid');assert.deepEqual(JSON.parse(JSON.stringify(v.features)),[{label:'A',detail:'B'}]);
 assert.equal(api.featureMethod('Direct purchase'),'buy_now');assert.equal(api.featureMethod('Not specified'),'unknown');
 assert.equal(api.customerQuoteVehicle({...candidate,inquiry_id:inquiry.id},numbered).features.length,0);
});

 test('synthetic payment rehearsal never authorizes and excludes reported or reversed amounts',()=>{const q={...complete,other_usd:'0'};const fn=load().rehearsePaymentStages;const reports=[{amount:'6000.25',state:'reported'},{amount:'250',state:'cleared'},{amount:'1200',state:'reversed'}];let x=fn(q,reports);assert.equal(x.stages[0].cleared,0n);assert.equal(x.stages[2].cleared,0n);assert.equal(x.authorization,false);assert.equal(x.acquisitionScenario,'Funding shortfall');reports[0].state='cleared';x=fn(q,reports);assert.equal(x.stages[0].remaining,0n);assert.equal(x.acquisitionScenario,'Hypothetical funding matched — approvals still required');assert.equal(fn(q,reports,true).acquisitionScenario,'Cancellation hold');reports[0].amount='6001';assert.equal(fn(q,reports).stages[0].excess,75n);assert.throws(()=>fn({...q,other_usd:'1'},reports),/Allocate other/);assert.throws(()=>fn(q,[{amount:'1',state:'unreported'},...reports.slice(1)]),/valid hypothetical/);});

test('QA handoff permits only preview origin/project and synthetic quote references',()=>{
 const origin='https://crm-preview.example.test',url='https://syntheticonly.supabase.co';
 const cfg={...config,acquisitionOrigin:origin,url,acquisitionProjectUrl:url,transactionDashboardEnabled:true,numberedQuotePreparationEnabled:true,numberedQuoteReviewEnabled:true,customerQuotePreviewEnabled:true};
 const get=(c=cfg,o=origin)=>{const window={LAKACHE_CRM_CONFIG:c};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','crm-acquisition.js'),'utf8'),{window,TextEncoder,location:{origin:o,protocol:'https:'}});return window.LakacheAcquisition.qaHandoffDraft};
 const q={vehicle:'Synthetic Highlander — QA ONLY',vin:'00000000000000000',number:'LAQ-2026-0123456789ABCDEF',private_note:'PRIVATE_SENTINEL'};
 const ref='11111111-2222-4333-8444-555555555555';
 const email='recipient@example.test';
 const draft=get()(q,ref,email);
 assert.equal(decodeURIComponent(new URL(draft.email).pathname),email);
 for(const bad of ['', 'user@example.test\nBcc:other@example.test','user@example.test?bcc=other@example.test'])assert.throws(()=>get()(q,ref,bad));
 assert.ok(draft.message.includes(origin+'/crm-customer-quote#quote='+ref));
 assert.ok(draft.message.includes('No payment is due'));
 assert.ok(!draft.message.includes('PRIVATE_SENTINEL'));
 assert.equal(new URL(draft.email).searchParams.get('body'),draft.message);
 assert.equal(new URL(draft.whatsapp).searchParams.get('text'),draft.message);
 for(const bad of ['','https://evil.test/#quote='+ref,ref+'?recipient=other',ref+'\nBcc:other@example.test'])assert.throws(()=>get()(q,bad,email));
 for(const bad of [{...q,vin:'12345678901234567'},{...q,vehicle:'Actual vehicle'},{...q,number:'LAQ\nBcc:other'}])assert.throws(()=>get()(bad,ref,email));
 assert.throws(()=>get({...cfg,customerQuotePreviewEnabled:false})(q,ref,email));
 assert.throws(()=>get({...cfg,url:'https://production.supabase.co',acquisitionProjectUrl:'https://production.supabase.co'})(q,ref,email));
 assert.throws(()=>get({...cfg,acquisitionOrigin:'https://production.example.test'},'https://production.example.test')(q,ref,email));
});
