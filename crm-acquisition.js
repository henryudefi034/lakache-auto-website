/* CRM acquisition extension. Disabled until separately approved test configuration. */
(function(){
'use strict';
const config=window.LAKACHE_CRM_CONFIG||{};
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const check=r=>{if(r.error)throw Error('Request unavailable');return r.data};
const fields=[
 ['vehicle','Year, make, model and trim','text',true,200],
 ['source','Source','select',true,['IAA','Copart','Dealership','Other approved source']],
 ['purchase_method','Purchase method','select',true,['Not specified','Auction','Direct purchase','Buy Now']],
 ['fuel_type','Engine / fuel type','text',false,100],['assessment','Assessment status (e.g. pending inspection)','text',true,200],
 ['listing_url','Original listing URL (internal)','url',true,2000],
 ['vin','VIN','text',false,17],['mileage','Mileage','number'],['mileage_unit','Mileage unit','select',true,['mi','km']],
 ['title_status','Title status (as reported, not verified)','text',true,200],['condition_summary','Customer-facing condition summary','textarea',true,2000],
 ['acquisition_estimate','Customer-facing acquisition estimate','money'],['service_fee','Customer-facing service fee','money'],['shipping_estimate','Customer-facing shipping estimate','money'],
 ['currency','Currency','text',true,3],['customer_note','Customer-facing notes','textarea',false,2000],
 ['private_note','Internal notes — never shared','textarea',false,4000],['confidential_cost','Confidential cost — never shared','money'],['referral_compensation','Referral compensation — never shared','money']
];
const intake=[
 ['destination_city','Destination city','text',false,200],['referral_source','Referral source (private)','text',false,200],
 ['preferred_make','Preferred make','text',false,100],['preferred_model','Preferred model(s)','text',false,150],
 ['year_from','Model year from','number'],['year_to','Model year to','number'],
 ['trim_preference','Preferred trim','text',false,100],['exterior_color','Exterior color','text',false,100],['interior_color','Interior color','text',false,100],
 ['max_mileage','Maximum mileage','number'],['mileage_unit','Mileage unit','select',true,['mi','km']],
 ['seating','Seating requirements','text',false,100],['fuel_preference','Fuel preference','text',false,100],['drivetrain_preference','Drivetrain preference','text',false,100],
 ['condition_preference','New or used','select',true,['Undecided','New','Used','Either']],['purchase_preference','Purchase method','select',true,['Either','Auction','Direct purchase']],
 ['budget_note','Budget, currency and flexibility','textarea',false,500],['requirements','Essential features and additional requirements','textarea',false,4000],['consultation','Consultation and next steps (private)','textarea',false,4000]
];
function input(form,[name,label,type,required,settings],value=''){
 const l=node('label',label), n=node(type==='textarea'?'textarea':type==='select'?'select':'input');
 if(type==='select'){for(const v of settings){const o=node('option',v);o.value=v;n.append(o)}}else if(type!=='textarea'){n.type=type==='money'?'number':type;if(type==='number'||type==='money'){n.min='0';n.step=type==='money'?'0.01':'1';n.max=type==='money'?'9999999999.99':'2147483647'}}
 if(typeof settings==='number')n.maxLength=settings;
 n.name=name;n.required=!!required;n.value=value??'';if(type==='select'&&!n.value)n.value=settings[0];if(name==='year_from'||name==='year_to'){n.min='1900';n.max='2100'}l.append(n);form.append(l);return n;
}
const button=(label,fn,cls='outline')=>{const b=node('button',label,cls);b.type='button';b.onclick=fn;return b};
function collect(form,defs){const out={};const data=new FormData(form);for(const [name,,type] of defs){const v=String(data.get(name)||'').trim();out[name]=type==='number'||type==='money'?(v===''?null:Number(v)):v}return out}
async function picture(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8000000)throw Error('Choose a JPEG, PNG or WebP under 8 MB');
 const bmp=await createImageBitmap(file);try{if(!bmp.width||!bmp.height||bmp.width*bmp.height>30000000)throw Error('Image dimensions too large');const c=node('canvas'),s=Math.min(1,900/Math.max(bmp.width,bmp.height));c.width=Math.max(1,Math.round(bmp.width*s));c.height=Math.max(1,Math.round(bmp.height*s));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bmp,0,0,c.width,c.height);for(const q of [.8,.65,.45,.3]){const url=c.toDataURL('image/jpeg',q);if(url.length<=250000)return url}throw Error('Photo too large')}finally{bmp.close()}
}
const shippingMethods={shared_container:"Shared container — standard",dedicated_container:"Dedicated container",roro:"RoRo (staff-arranged)",custom:"Custom shipping arrangement"};
const shippingLabel=v=>Object.prototype.hasOwnProperty.call(shippingMethods,v)?shippingMethods[v]:"Not recorded — confirm with representative";
const quoteLines=[
 ['purchase_usd','Vehicle purchase'],['auction_usd','Auction / seller fees'],['inland_usd','Inland transportation'],
 ['service_usd','Lakache Auto service fee'],['shipping_usd','Ocean shipping'],['other_usd','Other Lakache-managed expenses']
];
function scaledDecimal(value,scale,max){
 const s=String(value??'').trim();if(!s)return null;
 if(!new RegExp('^\\d+(?:\\.\\d{1,'+scale+'})?$').test(s))throw Error('Enter nonnegative decimal amounts with the displayed precision.');
 const [whole,frac='']=s.split('.');const n=BigInt(whole)*10n**BigInt(scale)+BigInt(frac.padEnd(scale,'0'));
 if(n>max)throw Error('Amount exceeds permitted range.');return n;
}
const cents=v=>scaledDecimal(v,2,999999999999n);
const fxUnits=v=>scaledDecimal(v,4,999999999999n);
function suggestedFee(purchase){
 // Owner-approved inclusive lower boundaries; zero/unknown purchase requires review.
 if(purchase===null||purchase===0n)return null;
 return 100000n+50000n*(purchase/1000000n);
}
function quoteMath(values){
 const numbers=quoteLines.map(([k])=>cents(values[k])),subtotal=numbers.reduce((a,v)=>a+(v??0n),0n);
 const rate=fxUnits(values.ngn_per_usd),budget=cents(values.budget_ngn);
 if(rate===0n)throw Error('Exchange rate must be greater than zero.');
 const total=numbers.some(n=>n===null)?null:subtotal;
 const clearing=cents(values.clearing_usd);
 const planningTotal=total===null||clearing===null?null:total+clearing;
 const convert=v=>v===null||rate===null||!values.fx_date||!String(values.fx_source??'').trim()?null:(v*rate+5000n)/10000n;
 const ngn=convert(total),planningNgn=convert(planningTotal);
 return {subtotal,total,ngn,clearing,planningTotal,planningNgn,budget,remaining:planningNgn===null||budget===null?null:budget-planningNgn,fee:suggestedFee(numbers[0])};
}
function quoteMoney(n,currency='USD'){
 if(n===null)return 'Not estimated';
 const abs=n<0n?-n:n;return (n<0n?'-':'')+currency+' '+(abs/100n).toLocaleString('en-US')+'.'+String(abs%100n).padStart(2,'0');
}

/* Staff-only quotation preparation. No offer number, issue/expiry date or acceptance. */

// Planning only. The supplied credit is a hypothetical or reconciled amount, never proof of receipt.
// Do not infer timing of "other" expenses or include independent destination costs.
function planQuotePayments(row,sourcingCreditUsd){
 const amounts=quoteLines.map(([k])=>cents(row[k]));
 if(amounts.some(n=>n===null)||amounts[0]===0n)throw Error('Complete acquisition/export costs required.');
 if(amounts[3]!==suggestedFee(amounts[0]))throw Error('Approved service fee required.');
 const credit=cents(sourcingCreditUsd);
 if(credit===null||credit>25000n||credit>amounts[3])throw Error('Sourcing credit must be between USD 0 and USD 250.');
 const aq=amounts[0]+amounts[1]+amounts[3],stage1=aq-credit;
 const total=amounts.reduce((a,b)=>a+b,0n);
 return {total,sourcingCredit:credit,stage1,stage2:amounts[2],stage3:amounts[4],unallocatedOther:amounts[5],remaining:total-credit};
}


// Synthetic rehearsal only: amounts are hypothetical and never read from bank or ledger records.
function rehearsePaymentStages(row, reports, cancellation=false){
 const plan=planQuotePayments(row,'0');
 if(plan.unallocatedOther!==0n)throw Error('Allocate other expenses before rehearsing payments.');
 const expected=[plan.stage1,plan.stage2,plan.stage3];
 if(!Array.isArray(reports)||reports.length!==3)throw Error('Three hypothetical payment reports required.');
 const stages=reports.map((r,i)=>{
  if(!['unreported','reported','cleared','reversed'].includes(r?.state))throw Error('Choose a test payment status.');
  const reported=cents(r.amount);
  if(reported===null||(r.state==='unreported'&&reported!==0n))throw Error('Enter a valid hypothetical payment amount.');
  const cleared=r.state==='cleared'?reported:0n;
  return {expected:expected[i],reported,cleared,remaining:expected[i]>cleared?expected[i]-cleared:0n,excess:cleared>expected[i]?cleared-expected[i]:0n};
 });
 return {stages,acquisitionScenario:cancellation?'Cancellation hold':stages[0].remaining>0n?'Funding shortfall':stages[0].excess>0n?'Excess funds — reconcile':'Hypothetical funding matched — approvals still required',authorization:false};
}
// Test handoff only. An access reference is not an authorization; the portal
// still enforces recipient identity, expiry and revocation server-side.
function qaHandoffEnabled(){
 return customerQuotePreviewEnabled()&&(
  (location.origin==='https://crm-preview.lakacheautos.com'&&config.url==='https://wxaktlpviyzwxhfqsexq.supabase.co')||
  (location.origin==='https://crm-preview.example.test'&&config.url==='https://syntheticonly.supabase.co'));
}
function qaRecipientEmail(value){const email=String(value||'').trim().toLowerCase();if(email.length>254||!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email))throw Error('Enter the authorized test email.');return email;}
function qaHandoffDraft(copy,reference,recipientEmail){
 const email=qaRecipientEmail(recipientEmail);
 if(!qaHandoffEnabled()||!copy||! / — QA ONLY$/.test(copy.vehicle)||!/^0{17}$/.test(copy.vin)||!/^LAQ-\d{4}-[A-F0-9]{16}$/.test(copy.number))throw Error('Test quotation handoff unavailable.');
 const id=String(reference||'').trim();
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw Error('Enter the exact authorized test access reference.');
 const url=location.origin+'/crm-customer-quote#quote='+id.toLowerCase();
 const subject='TEST ONLY — Lakache Auto quotation rehearsal '+copy.number;
 const message='Lakache Auto — TEST ONLY (not a customer offer)\n\nPlease use your authorized test email and one-time code to review the synthetic quotation, sample agreement and practice signature steps.\n\n'+url+'\n\nQuotation: '+copy.number+'\nNo payment is due. Do not forward this link or share verification codes.';
 return {subject,message,email:'mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message),whatsapp:'https://wa.me/?text='+encodeURIComponent(message)};
}
function qaHandoffPanel(copy,snapshot,checks,client,quoteId){
 const section=node('section',undefined,'record qa-handoff-panel');
 section.append(node('h4','Quotation sharing rehearsal — QA only'),node('p','Prepare a test email or WhatsApp message for an operator-provisioned recipient. This does not issue the quotation, grant access, start validity, send a message or record a signature.'));
 if(!snapshot||!checks.every(c=>c.ok)){
  section.append(node('p','Save the reviewed vehicle presentation and resolve all pre-issuance checks first.','review-check-pending'));return section;
 }
 let verified=null;
 const emailLabel=node('label');const recipient=node('input');recipient.type='email';recipient.maxLength=254;recipient.autocomplete='off';recipient.setAttribute('aria-label','Authorized test email');emailLabel.append(node('span','Authorized test email'),recipient);
 const confirmLabel=node('label',undefined,'customer-quote-review-consent'),confirmed=node('input');confirmed.type='checkbox';confirmed.disabled=true;confirmLabel.append(confirmed,node('span','I confirmed the intended operator-provisioned test recipient. WhatsApp contact is selected manually.'));
 const status=node('p','Verify the authorized test access before preparing a draft.');status.setAttribute('role','status');
 const actions=node('div',undefined,'qa-handoff-actions');const draft=node('textarea');draft.readOnly=true;draft.rows=8;draft.setAttribute('aria-label','Test sharing message');draft.hidden=true;
 const valid=()=>verified&&Date.parse(verified.access_expires_at)>Date.now();
 const copyButton=button('Copy test message',async()=>{try{if(!confirmed.checked||!valid()){reset();return}await navigator.clipboard.writeText(qaHandoffDraft(copy,verified.access_reference,verified.email).message);status.textContent='Test message copied. Select only the authorized test recipient.'}catch{status.textContent='Select and copy the message manually.'}},'crm-view-action');
 const mail=node('a','Open test email draft','crm-view-action'),whatsapp=node('a','Open test WhatsApp draft','crm-view-action');
 whatsapp.target='_blank';whatsapp.rel='noopener noreferrer';
 actions.append(copyButton,mail,whatsapp);actions.hidden=true;
 const hide=()=>{actions.hidden=true;draft.hidden=true;draft.value='';mail.removeAttribute('href');whatsapp.removeAttribute('href')};
 const reset=()=>{verified=null;confirmed.checked=false;confirmed.disabled=true;hide();status.textContent='Verify the authorized test access before preparing a draft.'};
 const update=()=>{hide();if(!valid()){reset();return}if(!confirmed.checked){status.textContent='Matching test access verified. Confirm the intended test recipient.';return}const v=qaHandoffDraft(copy,verified.access_reference,verified.email);draft.value=v.message;mail.href=v.email;whatsapp.href=v.whatsapp;draft.hidden=false;actions.hidden=false;status.textContent='Draft ready. The email is addressed to the matched test recipient; select the WhatsApp contact manually. Review before sending.'};
 const verify=button('Verify authorized test access',async()=>{reset();verify.disabled=true;status.textContent='Checking the exact numbered quotation…';try{
  const email=qaRecipientEmail(recipient.value);
  const rows=check(await client.rpc('crm_qa_verified_recipient_handoff',{p_quote:quoteId,p_email:email}));
  if(qaRecipientEmail(recipient.value)!==email)throw Error('Recipient changed.');
  if(!Array.isArray(rows)||rows.length!==1)throw Error('No unique matching active test access.');
  qaHandoffDraft(copy,rows[0].access_reference,email);
  if(!Number.isFinite(Date.parse(rows[0].access_expires_at))||Date.parse(rows[0].access_expires_at)<=Date.now())throw Error('Expired access.');
  verified={...rows[0],email};confirmed.disabled=false;update();
 }catch{reset();status.textContent='No verified test access is available. Ask the staging operator to check the exact quotation and recipient.'}finally{verify.disabled=false}},'crm-view-action');
 recipient.addEventListener('input',reset);
 confirmed.addEventListener('change',update);
 for(const a of [mail,whatsapp])a.addEventListener('click',e=>{if(!valid()||!confirmed.checked){e.preventDefault();reset()}});
 section.append(emailLabel,verify,confirmLabel,status,draft,actions);return section;
}

function paymentRehearsal(row){
 const section=node('section',undefined,'record');
 section.append(node('h4','Payment milestone rehearsal — QA only'),node('p','Practice with hypothetical amounts. Nothing is recorded, verified, collected, refunded or authorized. No real financial information.'));
 const form=node('form'),controls=[];
 ['Before purchase or bidding','Before inland transportation','Before international shipping'].forEach((label,i)=>{
  const group=node('fieldset');group.append(node('legend',label));
  const amount=input(group,['qa_amount_'+i,'Hypothetical reported USD','money',true], '0');
  const state=input(group,['qa_state_'+i,'Simulated status','select',true,['unreported','reported','cleared','reversed']], 'unreported');
  controls.push({amount,state});group.append(node('p','Reported or reversed amounts are not counted as cleared.'));form.append(group);
 });
 const hold=node('input');hold.type='checkbox';const holdLabel=node('label');holdLabel.append(hold,document.createTextNode(' Simulate cancellation request'));form.append(holdLabel);
 const result=node('div');result.setAttribute('role','status');
 const update=()=>{result.replaceChildren();try{
  const scenario=rehearsePaymentStages(row,controls.map(c=>({amount:c.amount.value,state:c.state.value})),hold.checked);
  scenario.stages.forEach((v,i)=>result.append(node('p','Stage '+(i+1)+' · Expected '+quoteMoney(v.expected)+' · Simulated cleared '+quoteMoney(v.cleared)+' · Remaining '+quoteMoney(v.remaining)+(v.excess?' · Excess '+quoteMoney(v.excess):''))));
  result.append(node('strong',scenario.acquisitionScenario),node('p','Purchase, bidding, payment requests and refunds remain disabled.'));
 }catch(e){result.append(node('p',e.message,'review-check-pending'));}};
 form.addEventListener('submit',e=>e.preventDefault());form.addEventListener('input',update);section.append(form,result);update();return section;
}


function wireInvoicePractice(client,quoteId){
 const section=node('section',undefined,'record');section.id='qa-wire-invoice';
 const status=node('p','Loading invoice rehearsal…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const body=node('div');let busy=false,retry=null;
 const labels={acquisition:'Vehicle acquisition and service',inland_transport:'Inland transportation',export_shipping:'Export shipping'};
 const reasons={not_received:'Credit not received',amount_mismatch:'Amount mismatch',duplicate_reference:'Duplicate reference',other_discrepancy:'Other discrepancy'};
 const money=v=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(v));
 const day=()=>new Date().toISOString().slice(0,10);
 function txt(tag,value){const n=node(tag,value);n.style.overflowWrap='anywhere';return n;}
 const valid=v=>/^\d{1,9}(\.\d{1,2})?$/.test(v)&&Number(v)>0;
 function print(docTitle,lines){
  const w=window.open('about:blank','_blank');if(!w){status.textContent='Allow a print window and retry.';return;}w.opener=null;
  const d=w.document;d.title='Lakache Auto — '+docTitle;
  const style=d.createElement('style');style.textContent=':root{color-scheme:light only}*{box-sizing:border-box}body{background:#fff;color:#17202a;font:16px/1.5 system-ui,sans-serif;margin:0}main{max-width:760px;margin:20px auto;padding:28px}h1{border-bottom:3px solid #c81d24;padding-bottom:12px;font-size:30px}h2{font-size:22px}p{overflow-wrap:anywhere;margin:12px 0}.notice{background:#fff4e0;padding:12px;font-weight:bold;border-left:4px solid #b36b00}@media print{main{padding:0;margin:0}button{display:none}}';d.head.append(style);
  const main=d.createElement('main');const append=(tag,text,cls)=>{const e=d.createElement(tag);e.textContent=text;if(cls)e.className=cls;main.append(e);};
  append('h1','LAKACHE AUTO');append('h2',docTitle);append('p','STAGING PRACTICE ONLY — NON-BINDING. NO PAYMENT DUE.','notice');
  for(const line of lines)append('p',line);
  const b=d.createElement('button');b.textContent='Print / Save as PDF';b.addEventListener('click',()=>w.print());main.append(b);d.body.append(main);
 }
 async function run(action='read',id=null,data={}){
  if(busy)return;busy=true;for(const b of section.querySelectorAll('button,input,select'))b.disabled=true;status.textContent='Checking staging finance record…';
  try{
   const result=check(await client.rpc('crm_qa_wire_practice',{p_quote:quoteId,p_action:action,p_id:id,p_data:data}));
   if(!section.isConnected)return;if(result?.practice!==true||result.authorization!==false)throw Error('Unexpected response');
   if(action==='report')retry=null;render(result);
   status.textContent=action==='read'?'Wire invoice rehearsal loaded.':action==='invoice'?'Practice invoice created. No payment requested.':action==='report'?'Transfer report saved — awaiting independent bank confirmation.':action==='match'?'Practice bank match recorded. Receipt preview available. No message sent.':'Discrepancy recorded. No payment confirmed or receipt created.';
  }catch(e){if(section.isConnected)status.textContent='Request not accepted. Check exact amount, dates, unique QA references, available balance and access. No payment confirmation assumed; refresh before retrying.';}
  finally{busy=false;for(const b of section.querySelectorAll('button,input,select'))b.disabled=false;}
 }
 function render(data){
  body.replaceChildren();
  if(!data.eligible){body.append(node('p',data.reason||'A confirmed practice signature is required.'));return;}
  if(!data.invoice){body.append(node('p','No numbered practice invoice for this quote.'));if(data.can_review)body.append(button('Prepare practice invoice',()=>run('invoice'),'crm-primary-action'));return;}
  const inv=data.invoice;const summary=node('div',undefined,'record');
  const matched=data.stages.reduce((n,s)=>n+Number(s.matched),0),remaining=data.stages.reduce((n,s)=>n+Number(s.remaining),0),pending=data.stages.reduce((n,s)=>n+Number(s.pending),0);
  summary.append(node('h4','Practice invoice'),txt('strong',inv.number),txt('p',inv.vehicle),txt('p','Quotation: '+inv.quote_number),node('p','Vehicle '+money(inv.purchase)+' · Seller fees '+money(inv.seller)),node('p','Service fee '+money(inv.service)+' · Inland '+money(inv.inland)+' · Shipping '+money(inv.shipping)),node('p','Total '+money(inv.total)+' · Independently practice matched '+money(matched)),node('strong','Outstanding '+money(remaining)),node('p',pending?pending+' reported transfer(s) awaiting review.':remaining===0?'Practice invoice fully matched.':'No pending bank review.'));
  const invoiceLines=['Invoice: '+inv.number,'Quotation: '+inv.quote_number,'Vehicle: '+inv.vehicle,'Prepared: '+new Date(inv.created_at).toLocaleDateString(),'Vehicle purchase: '+money(inv.purchase),'Seller fees: '+money(inv.seller),'Lakache service fee: '+money(inv.service),'Inland transportation: '+money(inv.inland),'Export shipping: '+money(inv.shipping),'Total USD: '+money(inv.total),'Independently practice matched: '+money(matched),'Outstanding: '+money(remaining),'Destination customs and clearing excluded. This practice invoice contains no bank transfer instructions.'];
  summary.append(button('Preview / print practice invoice',()=>print('Practice invoice',invoiceLines),'crm-view-action'));
  body.append(summary);
  if(data.reconciliation_hold)body.append(node('strong','RECONCILIATION HOLD — new transfer reporting and bank matching are blocked. Review the exception register in Finance.'));
  for(const s of data.stages){const rec=node('div',undefined,'record');rec.append(node('strong',labels[s.stage]),node('p','Expected '+money(s.expected)+' · Reported '+money(s.reported)),node('p','Bank matched '+money(s.matched)+' · Remaining '+money(s.remaining)));body.append(rec);}
  const form=node('form');form.append(node('h4','Record a reported wire transfer'));
  const stageLabel=node('label','Wire payment milestone'),stage=node('select');
  for(const s of data.stages.filter(v=>Number(v.expected)>0)){const opt=node('option',labels[s.stage]);opt.value=s.stage;stage.append(opt);}stageLabel.append(stage);form.append(stageLabel);
  const amount=input(form,['wire_amount','Reported wire amount (USD)','money',true]);amount.min='0.01';
  const reference=input(form,['wire_ref','Synthetic sender transfer reference','text',true,48]);reference.placeholder='QA-WIRE-1234';
  const date=input(form,['wire_date','Reported transfer date','date',true],day());date.max=day();
  const submit=button('Record reported wire',()=>{const v=amount.value.trim(),ref=reference.value.trim().toUpperCase();if(!valid(v)||!/^QA-WIRE-[A-Z0-9-]{4,40}$/.test(ref)||!date.value){status.textContent='Use a positive amount, date and QA-WIRE- reference. Do not enter a real transfer reference.';return;}
   const values={stage:stage.value,amount:v,reference:ref,date:date.value};const key=JSON.stringify(values);if(!retry||retry.key!==key)retry={key,id:crypto.randomUUID()};run('report',retry.id,values);
  },'crm-primary-action');form.addEventListener('submit',e=>{e.preventDefault();submit.click()});form.append(submit);if(!data.reconciliation_hold)body.append(form);body.append(node('h4','Reported transfers and bank review'));
  if(!data.reports.length)body.append(node('p','No reported transfers.'));
  for(const p of data.reports){
   const rec=node('section',undefined,'record');
   rec.append(txt('strong',p.reference),node('p',labels[p.stage]+' · '+money(p.amount)+' · '+p.date),node('strong',p.decision==='pending'?'Awaiting bank confirmation':p.decision==='matched'?'Practice bank matched':'Not confirmed — '+(reasons[p.reason]||'Discrepancy')));
   if(p.decision==='matched'&&p.receipt_number){
    rec.append(txt('p','Receipt: '+p.receipt_number),node('p','Bank match date: '+p.bank_date+' · '+money(p.bank_amount)));
    const receiptLines=['Receipt: '+p.receipt_number,'Invoice: '+inv.number,'Quotation: '+inv.quote_number,'Vehicle: '+inv.vehicle,'Payment milestone: '+labels[p.stage],'Simulated independently matched amount: '+money(p.bank_amount),'Practice match date: '+p.bank_date,'No real bank transaction. This is not a valid commercial receipt.'];
    rec.append(button('Preview / print practice receipt',()=>print('Practice payment receipt',receiptLines),'crm-view-action'));
    rec.append(txt('p','Practice customer confirmation text — not sent: We have matched your simulated wire transfer of '+money(p.bank_amount)+' against invoice '+inv.number+'. Practice receipt '+p.receipt_number+'. No actual payment was received.'));
   } else if(p.decision==='pending'&&data.can_review){
    const review=node('form');review.append(node('h4','Independent bank match — owner only'),node('p','Use synthetic values only. The sender report is not proof of credit.'));
    const bankAmt=input(review,['bank_amount','Independently observed bank credit (USD)','money',true]);bankAmt.min='0.01';
    const bankRef=input(review,['bank_reference','Unique synthetic bank transaction reference','text',true,48]);bankRef.placeholder='QA-BANK-1234';
    const bankDate=input(review,['bank_date','Bank credit date','date',true]);bankDate.max=day();
    const label=node('label');const confirmed=node('input');confirmed.type='checkbox';label.append(confirmed,document.createTextNode(' I independently checked the simulated bank credit, recipient, currency, exact amount and reference.'));review.append(label);
    const verify=button('Confirm practice bank match',()=>{const a=bankAmt.value.trim(),ref=bankRef.value.trim().toUpperCase();if(!confirmed.checked||!valid(a)||Number(a)!==Number(p.amount)||!/^QA-BANK-[A-Z0-9-]{4,40}$/.test(ref)||!bankDate.value){status.textContent='Independent confirmation, exact amount, credit date and QA-BANK- reference are required. No receipt generated.';return;}run('match',p.id,{amount:a,reference:ref,date:bankDate.value,bank_checked:true});},'crm-primary-action');
    if(!data.reconciliation_hold)review.append(verify);else review.append(node('p','Matching blocked until exception review is resolved.'));
    const whyLabel=node('label','Discrepancy reason'),why=node('select');for(const [k,v] of Object.entries(reasons)){const o=node('option',v);o.value=k;why.append(o)}whyLabel.append(why);review.append(whyLabel,button('Reject practice wire report',()=>run('reject',p.id,{reason:why.value}),'crm-view-action'));
    review.addEventListener('submit',e=>e.preventDefault());rec.append(review);
   }else if(p.decision==='pending')rec.append(node('p','Owner review required before confirmation.'));
   body.append(rec);
  }
 }
 section.append(node('h4','Staging wire invoices and bank reconciliation'),node('p','Separate finance rehearsal. Prior operational practice payments are not counted here. Do not enter bank details or real transaction data. Reported wires never count as confirmed until the owner independently matches a simulated bank credit. No real payment request, receipt delivery or funds authorization.'),button('Refresh wire invoice',()=>run(),'crm-view-action'),status,body);
 queueMicrotask(()=>{if(section.isConnected)run()});return section;
}

function operationsRehearsal(client,quoteId){
 const section=node('section',undefined,'record');section.id='qa-operations-rehearsal';
 const status=node('p','Loading practice transaction…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const body=node('div');let busy=false,retry=null;
 const labels={acquisition:'Vehicle acquisition',inland_transport:'Inland transport',export_shipping:'Export shipping',delivery:'Delivery',cancellation_hold:'Cancellation hold',refund_review:'Refund review'};
 const money=v=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(v));
 async function run(action='read'){
  if(busy)return;busy=true;for(const b of section.querySelectorAll('button'))b.disabled=true;status.textContent='Checking practice transaction…';
  try{
   if(action!=='read'&&(!retry||retry.action!==action))retry={action,id:crypto.randomUUID()};
   const result=check(await client.rpc('crm_qa_operations_rehearsal',{p_quote:quoteId,p_action:action,...(action==='read'?{}:{p_event:retry.id})}));
   if(!section.isConnected)return;
   if(result?.practice!==true||result.authorization!==false)throw Error('Unexpected response');
   if(action!=='read')retry=null;
   render(result);status.textContent=action==='read'?'Practice transaction loaded.':'Practice milestone recorded. No real action authorized.';
  }catch(e){if(section.isConnected){body.replaceChildren();status.textContent='Practice transaction unavailable. Refresh to confirm the current state before retrying.';}}
  finally{busy=false;for(const b of section.querySelectorAll('button'))b.disabled=false;}
 }
 function render(data){
  body.replaceChildren();
  if(!data.eligible){body.append(node('p',data.reason||'A confirmed practice signature is required.'));return;}
  const summary=node('div',undefined,'record');
  summary.append(node('h4','Current owner-confirmed wire ledger'),node('p','Expected '+money(data.totals.expected)+' · Reported '+money(data.totals.reported)),node('p','Independently matched '+money(data.totals.verified)+' · Remaining '+money(data.totals.remaining)),node('p','Excess '+money(data.totals.excess))); if(data.legacy_event_count)summary.append(node('p',data.legacy_event_count+' historical rehearsal milestone(s) are preserved separately; they do not authorize progression under the current wire ledger.')); if(data.reconciliation_hold)summary.append(node('strong','Financial reconciliation / correction HOLD — no acquisition, transport, shipping or delivery progression.'));
  if(data.pending)summary.append(node('strong','Payment review pending — progression blocked.'));
  if(data.excess)summary.append(node('strong','Payment excess — reconciliation required before progression.'));
  if(data.held)summary.append(node('strong','Cancellation hold — procurement and shipment progression blocked.'));
  if(data.delivered)summary.append(node('strong','Practice delivery complete.'));
  body.append(summary);
  const timeline=node('section',undefined,'record');timeline.append(node('h4','Practice transaction timeline'));
  for(const step of ['acquisition','inland_transport','export_shipping','delivery','cancellation_hold','refund_review']){
   const event=data.events.find(x=>x.action===step);
   if(!event&&['cancellation_hold','refund_review'].includes(step)&&!data.actions.includes(step))continue;
   const row=node('div',undefined,'record');row.append(node('strong',labels[step]),node('p',event?'Practice recorded · '+new Date(event.recorded_at).toLocaleString()+' · QA '+event.id.slice(0,8).toUpperCase():data.actions.includes(step)?'Available for practice review':'Not yet available'));
   if(data.actions.includes(step))row.append(button('Record practice '+labels[step].toLowerCase(),()=>run(step),'crm-view-action'));
   timeline.append(row);
  }
  body.append(timeline,node('p','This timeline does not authorize funds collection, bidding, purchases, transportation, delivery, or refunds. Refund review records a review requirement only.'));
 }
 section.append(node('h4','Staging transaction operations — practice only'),node('p','Rehearse acquisition, transport, shipment and delivery only after the current owner-confirmed wire milestone balances are satisfied and financial holds are cleared. Prior practice payment records do not authorize progression.'),button('Refresh practice transaction',()=>run(),'crm-view-action'),status,body);
 return {section,refresh:()=>run()};
}

function persistentPaymentRehearsal(client,quoteId){
 const section=node('section',undefined,'record');section.id='qa-persistent-payment';
 const title=node('h4','Staging payment ledger — practice only');
 const notice=node('p','Record synthetic payment reports and review them separately. These are private QA records, not bank transactions. No payment requests, refunds, bidding or purchase authorization.');
 const status=node('p','Loading practice payment ledger…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const body=node('div');const operations=operationsRehearsal(client,quoteId);const labels={acquisition:'Before vehicle acquisition',inland_transport:'Before inland transport',export_shipping:'Before international shipping'};
 const money=v=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(v));
 let busy=false,reportRetry=null;
 const valid=s=>/^\d{1,9}(\.\d{1,2})?$/.test(s)&&Number(s)>0&&Number(s)<=999999999;
 async function run(action,args={}){
   if(busy)return;busy=true;for(const b of section.querySelectorAll('button,input,select'))b.disabled=true;status.textContent='Checking staging ledger…';
   try{const result=check(await client.rpc('crm_qa_payment_rehearsal',{p_quote:quoteId,p_action:action,...args}));if(!section.isConnected)return;
     if(result?.practice!==true||result.authorization!==false)throw Error('Unexpected response');
     if(action==='report')reportRetry=null;
     render(result);operations.refresh();status.textContent=action==='read'?'Practice ledger loaded.':action==='report'?'Synthetic report recorded; not cleared.':'Practice review recorded.';
   }catch(e){if(section.isConnected)status.textContent='Practice ledger unavailable or request rejected. Reload to check existing records before retrying. No funds or authorization assumed.';}
   finally{busy=false;for(const b of section.querySelectorAll('button,input,select'))b.disabled=false;}
 }
 function render(data){
   body.replaceChildren();
   if(!data.eligible){body.append(node('p',data.reason||'A confirmed practice signature is required.'));return;}
   const totals=node('div',undefined,'record');
   totals.append(node('h4','Milestone balances'));
   for(const s of data.stages){const row=node('div',undefined,'record');row.append(node('strong',labels[s.stage]||s.stage),node('p','Expected '+money(s.expected)+' | Reported '+money(s.reported)),node('p','Practice cleared '+money(s.cleared)+' | Remaining '+money(s.remaining)+(Number(s.excess)>0?' | Excess '+money(s.excess)+' — reconcile before use':'')));totals.append(row);}
   body.append(totals);
   const form=node('form');form.append(node('h4','Record a synthetic payment report'));
   const label=node('label','Milestone'),stage=node('select');stage.required=true;
   for(const s of data.stages.filter(s=>Number(s.expected)>0)){const opt=node('option',labels[s.stage]);opt.value=s.stage;stage.append(opt);}label.append(stage);form.append(label);
   const amount=input(form,['practice_amount','Practice reported amount (USD)','money',true]);
   amount.max='999999999';amount.min='0.01';amount.placeholder='0.00';
   const submit=button('Record practice payment',()=>{const v=amount.value.trim();if(!valid(v)){status.textContent='Enter a positive practice USD amount, up to two decimals.';return;}
     const fingerprint=stage.value+':'+v;if(!reportRetry||reportRetry.fingerprint!==fingerprint)reportRetry={fingerprint,id:crypto.randomUUID()};
     run('report',{p_report:reportRetry.id,p_stage:stage.value,p_amount:v});
   },'crm-primary-action');
   form.addEventListener('submit',e=>{e.preventDefault();submit.click()});form.append(submit);body.append(form);
   const records=node('div');records.append(node('h4','Practice payment history'));
   if(!data.reports.length)records.append(node('p','No synthetic payment reports recorded.'));
   for(const p of data.reports){const rec=node('section',undefined,'record');rec.append(node('strong',labels[p.stage]),node('p','QA reference '+p.id.slice(0,8).toUpperCase()+' · '+new Date(p.reported_at).toLocaleString()),node('p','Reported '+money(p.amount)+' · '+(p.decision==='pending'?'Awaiting review':p.decision==='verified'?'Practice verified '+money(p.verified):'Practice rejected'))); 
     if(data.can_review&&p.decision==='pending'){
       const reviewForm=node('form');const verified=input(reviewForm,['practice_verified','Practice verified amount (USD)','money',true],String(p.amount));verified.min='0.01';verified.max=String(p.amount);
       const approve=button('Verify practice amount',()=>{const v=verified.value.trim();if(!valid(v)||Number(v)>Number(p.amount)){status.textContent='Verified amount must be positive and cannot exceed the reported amount.';return;}run('review',{p_report:p.id,p_amount:v,p_decision:'verified'});},'crm-primary-action');
       const reject=button('Reject practice report',()=>run('review',{p_report:p.id,p_amount:0,p_decision:'rejected'}),'crm-view-action');
       reviewForm.addEventListener('submit',e=>{e.preventDefault();approve.click()});reviewForm.append(approve,reject);rec.append(reviewForm);
     }records.append(rec);
   }body.append(records,node('p','Payment, bidding, procurement and refunds are disabled. Cleared values are practice only.'));
 }
 section.append(title,notice,button('Refresh practice ledger',()=>run('read'),'crm-view-action'),status,body,operations.section);
 queueMicrotask(()=>{if(section.isConnected)run('read');});return section;
}

function prepareQuoteWorkingCopy(row,candidate,inquiry){
 if(!row||!candidate||!inquiry||!inquiry.buyer_id||['won','lost','closed'].includes(inquiry.status))throw Error('An active buyer-linked inquiry is required.');
 if(!row.id||row.inquiry_id!==inquiry.id||row.candidate_id!==candidate.id||row.vehicle!==candidate.vehicle||(row.vin||'')!==(candidate.vin||''))throw Error('Save a fresh estimate for the current candidate before preparing a working copy.');
 const amounts=quoteLines.map(([k])=>cents(row[k]));
 if(amounts.some(n=>n===null)||amounts[0]===0n)throw Error('All Lakache-managed costs and a positive vehicle purchase price are required.');
 const fee=suggestedFee(amounts[0]);
 if(amounts[3]!==fee)throw Error('Saved service fee differs from the approved schedule. Review and save a reconciled estimate.');
 const total=amounts.reduce((a,b)=>a+b,0n);
 const rate=fxUnits(row.ngn_per_usd);
 let fx=null;
 if(rate!==null){
  if(rate===0n||!/^\d{4}-\d{2}-\d{2}$/.test(row.fx_date||'')||row.fx_date>new Date().toISOString().slice(0,10)||!String(row.fx_source||'').trim())throw Error('Review dated exchange-rate information.');
  // Do not copy free-text source, customer budget, clearing estimate, assumptions, or other private fields into a printable document.
  fx={date:row.fx_date};
  fx.rate=(rate/10000n).toLocaleString('en-US')+'.'+String(rate%10000n).padStart(4,'0');
  fx.amount=quoteMoney((total*rate+5000n)/10000n,'NGN');
 }
 return {shippingMethod:shippingLabel(row.shipping_method),reference:String(row.id),vehicle:String(row.vehicle),vin:String(row.vin||''),lines:quoteLines.map(([,label],i)=>({label,amount:quoteMoney(amounts[i])})),total:quoteMoney(total),fx};
}
function printQuoteWorkingCopy(copy){
 // New isolated document, no network resources, no HTML interpolation of data.
 const w=window.open('about:blank','_blank');
 if(!w)throw Error('Allow the print window and try again.');
 w.opener=null;
 const d=w.document;
 d.title=copy.number?'Lakache Auto — '+copy.number+' — pre-issuance review':'Lakache Auto — internal quotation working copy';
 const el=(tag,value,cls)=>{const n=d.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n};
 const style=el('style',`*{box-sizing:border-box}body{font:15px/1.5 system-ui,sans-serif;margin:0;color:#15202d;background:#f1f4f7}main{max-width:820px;margin:24px auto;background:#fff;padding:40px;border:1px solid #dce3e9}header{border-bottom:3px solid #bf1e2e;padding-bottom:18px}h1{margin:0;font-size:30px;letter-spacing:1px}h1 span{color:#bf1e2e}h2{font-size:24px;margin:18px 0 10px}h3{font-size:17px;margin:22px 0 6px}p{margin:8px 0;overflow-wrap:anywhere}.notice{background:#fff2dc;border-left:4px solid #a45f00;padding:12px 15px;font-weight:750}.meta{font-size:13px;color:#48576a}table{border-collapse:collapse;width:100%;margin:10px 0}th,td{padding:10px 6px;border-bottom:1px solid #ddd;text-align:left}td:last-child,th:last-child{text-align:right;white-space:nowrap}.total{font-size:17px;font-weight:750;background:#eef2f5}button{margin:18px 0 0;padding:12px 20px;background:#172332;color:#fff;border:0;border-radius:5px;font:inherit;cursor:pointer}@media(max-width:550px){main{margin:0;padding:16px;overflow-wrap:anywhere}th,td{padding:9px 3px}th:last-child{white-space:normal}table{font-size:14px}.total{font-size:15px}h1{font-size:23px}h2{font-size:20px}}@media print{@page{margin:15mm}body{background:#fff}main{border:0;margin:0;padding:0;max-width:none}button{display:none}tr{break-inside:avoid}}`);
 const viewport=d.createElement('meta');viewport.name='viewport';viewport.content='width=device-width, initial-scale=1';
 d.head.append(viewport,style);
 const main=el('main'),header=el('header'),brand=el('h1','LAKACHE ');brand.append(el('span','AUTO'));
 header.append(brand,el('p','Vehicle acquisition & export services'));main.append(header,el('h2',copy.number?'Numbered quotation — pre-issuance review':'Quotation working copy'),el('p','INTERNAL DRAFT — NOT ISSUED · DO NOT SEND OR PAY','notice'),el('p',copy.number?'Quotation: '+copy.number+' · Prepared: '+new Date(copy.preparedAt).toLocaleString():'Saved estimate reference: '+copy.reference,'meta'),el('h3',copy.vehicle),el('p','VIN: '+(copy.vin||'Not recorded'),'meta'));
 const table=el('table'),head=el('thead'),tr=el('tr');tr.append(el('th','Lakache Auto scope'),el('th','Estimated USD charges'));head.append(tr);table.append(head);
 const body=el('tbody');
 for(const line of copy.lines){const r=el('tr');r.append(el('td',line.label),el('td',line.amount));body.append(r)}
 const total=el('tr',undefined,'total');total.append(el('td','Estimated Lakache Auto charges'),el('td',copy.total));body.append(total);table.append(body);main.append(table);if(copy.shippingMethod)main.append(el('p','Ocean shipping method: '+copy.shippingMethod));
 if(copy.fx)main.append(el('p','Indicative NGN conversion: '+copy.fx.amount+' · '+copy.fx.rate+' NGN/USD · '+copy.fx.date+'. For internal review; no exchange rate or payment currency commitment.'));
 if(copy.number){
  main.append(el('h3','Proposed staged payment schedule — no funds verified'));
  for(const stage of copy.stages)main.append(el('p',stage.label+': '+stage.amount));
  if(copy.other)main.append(el('p','Other expenses awaiting milestone allocation: '+copy.other,'notice'));
  main.append(el('p','The full vehicle purchase amount, applicable seller/auction fees and service fee must clear before vehicle acquisition. A separately agreed sourcing payment, if verified and allocated, is credited once against the service fee. No credit has been assumed here.'),el('p','48-hour validity starts only upon formal issuance. No issue or expiry date is assigned to this review copy.'));
 }
 main.append(el('h3','Excluded from Lakache Auto charges'),el('p','Destination customs duties, taxes, port and clearing charges are arranged and paid directly by the customer through their independent clearing agent. Destination local delivery is excluded unless separately agreed.'),el('h3','Before issuance'),el('p','Verify vehicle availability and condition, included costs, customer identity, payment currency, quotation validity and approved service agreement. This document does not establish an offer, contract or payment authorization.'));
 const print=el('button','Print working copy / Save as PDF');print.type='button';print.onclick=()=>w.print();main.append(print);d.body.replaceChildren(main);
}

function quoteDraftEnabled(){return enabled()&&config.quoteDraftEnabled===true}


function transactionDashboardEnabled(){return quoteDraftEnabled()&&config.transactionDashboardEnabled===true}
function numberedQuotePreparationEnabled(){return transactionDashboardEnabled()&&config.numberedQuotePreparationEnabled===true}
async function reserveQuoteNumber(client,row,candidate,inquiry){
 if(!numberedQuotePreparationEnabled())throw Error('Numbered quote preparation unavailable.');
 prepareQuoteWorkingCopy(row,candidate,inquiry);
 const result=check(await client.rpc('crm_acquisition_prepare_quote',{p_source:row.id,p_inquiry:inquiry.id,p_buyer:inquiry.buyer_id,p_candidate:candidate.id}));
 if(typeof result!=='string'||!/^LAQ-[0-9]{4}-[A-F0-9]{16}$/.test(result))throw Error('Unable to confirm reservation. Check transaction history before retrying.');
 return result;
}

function numberedQuoteReviewEnabled(){return numberedQuotePreparationEnabled()&&config.numberedQuoteReviewEnabled===true}
function customerQuotePreviewEnabled(){return numberedQuoteReviewEnabled()&&config.customerQuotePreviewEnabled===true}
const featureMethod=method=>['Direct purchase','Buy Now','buy_now'].includes(method)?'buy_now':['Auction','auction_bid'].includes(method)?'auction_bid':'unknown';
function parseVehicleFeatures(value,confirmed){
 const lines=String(value??'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(lines.length>24)throw Error('Enter up to 24 vehicle features.');
 if(lines.length&&!confirmed)throw Error('Confirm that the listed features were verified for this specific vehicle.');
 const result=lines.map(line=>{
  const parts=line.split('|').map(s=>s.trim());
  if(parts.length!==2||!parts[0]||!parts[1]||parts[0].length>100||parts[1].length>300||parts.some(x=>/[\x00-\x1f\x7f]/.test(x)))throw Error('Use one feature | description per line (100 and 300 characters maximum).');
  return {label:parts[0],detail:parts[1]};
 });
 if(new Set(result.map(x=>x.label.toLowerCase())).size!==result.length)throw Error('List each feature only once.');
 if(new TextEncoder().encode(JSON.stringify(result)).length>11500)throw Error('The feature list is too long.');
 return result;
}
function safeVehicleFeatures(value){
 if(!Array.isArray(value))return [];
 return value.slice(0,24).filter(x=>x&&typeof x.label==='string'&&typeof x.detail==='string'&&x.label.trim()&&x.detail.trim()&&x.label.length<=100&&x.detail.length<=300).map(x=>({label:x.label,detail:x.detail}));
}
function customerQuoteVehicle(candidate,row){
 if(!candidate||candidate.id!==row.candidate_id||candidate.inquiry_id!==row.inquiry_id||candidate.vehicle!==row.vehicle||(candidate.vin||'')!==(row.vin||''))return null;
 const photos=Array.isArray(candidate.photos)?candidate.photos.filter(p=>typeof p==='string'&&p.length<=250000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p)).slice(0,3):[];
 const mileage=Number.isInteger(candidate.mileage)&&candidate.mileage>=0&&['mi','km'].includes(candidate.mileage_unit)?candidate.mileage.toLocaleString('en-US')+' '+candidate.mileage_unit:null;
 return {photos,mileage,purchaseMethod:featureMethod(candidate.purchase_method),features:safeVehicleFeatures(candidate.vehicle_features),titleStatus:typeof candidate.title_status==='string'?candidate.title_status.slice(0,200):'',condition:typeof candidate.condition_summary==='string'?candidate.condition_summary.slice(0,2000):''};
}
// The immutable numbered snapshot, not the editable candidate or estimate, is the source of prices.
function numberedQuoteReview(row,scope){
 if(!row||!scope?.buyer_id||row.inquiry_id!==scope.id||row.buyer_id!==scope.buyer_id||!/^LAQ-[0-9]{4}-[A-F0-9]{16}$/.test(row.quote_number||'')||!row.vehicle||!row.prepared_at||!Number.isFinite(Date.parse(row.prepared_at))||row.validity_hours!==48)throw Error('Numbered quotation scope or metadata unavailable.');
 const amounts=quoteLines.map(([k])=>cents(row[k]));
 const p=planQuotePayments(row,'0');
 // Stored aggregate is wider than individual line-item precision.
 const total=scaledDecimal(row.lakache_total_usd,2,999999999999999n);
 if(total!==p.total)throw Error('Stored quotation total does not reconcile.');
 const rate=fxUnits(row.ngn_per_usd);
 let fx=null;
 if(rate!==null){
  if(rate===0n||!/^\d{4}-\d{2}-\d{2}$/.test(row.fx_date||'')||row.fx_date>row.prepared_at.slice(0,10))throw Error('Stored exchange-rate date unavailable.');
  const converted=(total*rate+5000n)/10000n;
  if(scaledDecimal(row.indicative_total_ngn,2,999999999999999999999999999n)!==converted)throw Error('Stored indicative conversion does not reconcile.');
  fx={date:row.fx_date,rate:(rate/10000n).toLocaleString('en-US')+'.'+String(rate%10000n).padStart(4,'0'),amount:quoteMoney(converted,'NGN')};
 }else if(row.fx_date||row.indicative_total_ngn!=null)throw Error('Inconsistent stored exchange-rate information.');
 return {shippingMethod:shippingLabel(row.shipping_method),number:row.quote_number,preparedAt:row.prepared_at,vehicle:row.vehicle,vin:row.vin||'',lines:quoteLines.map(([,label],i)=>({label,amount:quoteMoney(amounts[i])})),total:quoteMoney(total),fx,
 stages:[{label:'Stage 1 — vehicle, seller fees and service fee',amount:quoteMoney(p.stage1)},{label:'Stage 2 — inland transport',amount:quoteMoney(p.stage2)},{label:'Stage 3 — international shipping',amount:quoteMoney(p.stage3)}],other:p.unallocatedOther>0n?quoteMoney(p.unallocatedOther):null};
}
async function numberedQuoteReviewData(client,inquiry,quoteId){
 if(!numberedQuoteReviewEnabled()||!quoteId||!inquiry?.buyer_id)throw Error('Numbered quotation review unavailable.');
 const current=()=>client.from('crm_inquiries').select('id,buyer_id,status').eq('id',inquiry.id).maybeSingle().then(check);
 const before=await current();
 if(!before||before.id!==inquiry.id||before.buyer_id!==inquiry.buyer_id)throw Error('Inquiry buyer changed.');
 const row=check(await client.from('crm_acquisition_numbered_quotes').select('id,inquiry_id,buyer_id,candidate_id,source_estimate_id,quote_number,vehicle,vin,purchase_usd,auction_usd,inland_usd,service_usd,shipping_usd,shipping_method,other_usd,lakache_total_usd,ngn_per_usd,fx_date,indicative_total_ngn,validity_hours,prepared_at').eq('id',quoteId).eq('inquiry_id',inquiry.id).eq('buyer_id',inquiry.buyer_id).maybeSingle());
 if(!row||row.id!==quoteId)throw Error('Numbered quotation unavailable.');
 const copy=numberedQuoteReview(row,before);
 const [issued,candidate,latest,cancellations,snapshot]=await Promise.all([
  client.from('crm_acquisition_quote_issuances').select('quote_id').eq('quote_id',quoteId).maybeSingle().then(check),
  client.from('crm_acquisition_candidates').select(customerQuotePreviewEnabled()?'id,inquiry_id,vehicle,vin,photos,mileage,mileage_unit,title_status,condition_summary,purchase_method,vehicle_features':'id,inquiry_id,vehicle,vin').eq('id',row.candidate_id).eq('inquiry_id',inquiry.id).maybeSingle().then(check),
  client.from('crm_acquisition_quote_drafts').select('id').eq('inquiry_id',inquiry.id).eq('candidate_id',row.candidate_id).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1).then(check),
  client.from('crm_acquisition_cancellation_requests').select('id').eq('inquiry_id',inquiry.id).eq('buyer_id',inquiry.buyer_id).limit(1).then(check),
  customerQuotePreviewEnabled()?client.from('crm_acquisition_customer_quote_snapshots').select('quote_id,vehicle_details,reviewed_at').eq('quote_id',quoteId).maybeSingle().then(check):null
 ]);
 const after=await current();
 if(!after||after.id!==inquiry.id||after.buyer_id!==inquiry.buyer_id)throw Error('Inquiry buyer changed.');
 if(issued)throw Error('Quotation is already issued; pre-issuance review unavailable.');
 const checks=[
  {label:'Inquiry remains open',problem:'Inquiry is no longer open',ok:!['won','lost','closed'].includes(after.status)},
  {label:'Current candidate matches the numbered snapshot',problem:'Current candidate no longer matches the numbered quotation',ok:!!candidate&&candidate.id===row.candidate_id&&candidate.inquiry_id===inquiry.id&&candidate.vehicle===row.vehicle&&(candidate.vin||'')===(row.vin||'')},
  {label:'Numbered snapshot uses the latest saved estimate',problem:'Numbered quotation does not use the latest saved estimate',ok:latest.length===1&&latest[0].id===row.source_estimate_id},
  {label:'No recorded cancellation request in this inquiry',problem:'Cancellation request recorded — resolve before issuing',ok:cancellations.length===0},
  {label:'All expenses allocated to milestones',problem:'Some expenses still require milestone allocation',ok:copy.other===null}
 ];
 const raw=candidate&&customerQuoteVehicle(candidate,row)?{photos:candidate.photos,mileage:candidate.mileage??null,mileage_unit:candidate.mileage_unit,title_status:candidate.title_status,condition_summary:candidate.condition_summary,purchase_method:featureMethod(candidate.purchase_method),vehicle_features:safeVehicleFeatures(candidate.vehicle_features)}:null;
 if(snapshot&&(snapshot.quote_id!==quoteId||!snapshot.vehicle_details||!Number.isFinite(Date.parse(snapshot.reviewed_at))))throw Error('Saved vehicle presentation unavailable.');
 const vehicle=!customerQuotePreviewEnabled()?null:snapshot?customerQuoteVehicle({...snapshot.vehicle_details,id:row.candidate_id,inquiry_id:row.inquiry_id,vehicle:row.vehicle,vin:row.vin},row):customerQuoteVehicle(candidate,row);
 return {copy,checks,vehicle,snapshot,raw,paymentPlanSource:Object.fromEntries(quoteLines.map(([key])=>[key,row[key]]))};
}

function transactionRows(rows,scope,nowMs=Date.now()){
 const belongs=x=>x.inquiry_id===scope.id&&x.buyer_id===scope.buyer_id;
 const quotes=rows.quotes.filter(belongs),quoteIds=new Set(quotes.map(q=>q.id));
 const issuance=new Map(rows.issuances.filter(x=>quoteIds.has(x.quote_id)).map(x=>[x.quote_id,x]));
 const agreements=rows.agreements.filter(x=>issuance.has(x.quote_id)),agreementIds=new Set(agreements.map(x=>x.id));
 const agreementByQuote=new Map(agreements.map(x=>[x.quote_id,x]));
 const payments=rows.payments.filter(x=>belongs(x)&&(x.stage==='sourcing'?x.agreement_id===null:agreementIds.has(x.agreement_id)));
 const paymentIds=new Set(payments.map(x=>x.id)),reviews=new Map(rows.reviews.filter(x=>paymentIds.has(x.payment_report_id)).map(x=>[x.payment_report_id,x]));
 const cancellations=rows.cancellations.filter(x=>belongs(x)&&(x.quote_id===null||quoteIds.has(x.quote_id)));
 const cancellationIds=new Set(cancellations.map(x=>x.id));
 return {
  quotes:quotes.map(q=>{const i=issuance.get(q.id),a=agreementByQuote.get(q.id),exp=i?Date.parse(i.expires_at):NaN;return {id:q.id,number:q.quote_number,vehicle:q.vehicle,total:q.lakache_total_usd,preparedAt:q.prepared_at,issueState:!i?'Prepared — not issued':!Number.isFinite(exp)?'Issue window unavailable':exp<=nowMs?'Issue window expired':'Issued — within validity window',expiresAt:i?.expires_at??null,agreementState:a?'Agreement evidence recorded — not a signature validation':'No agreement evidence',signedAt:a?.signed_at??null}}),
  payments:payments.map(p=>{const r=reviews.get(p.id);return {reference:p.internal_reference,stage:p.stage,amount:p.amount_usd,reportedAt:p.reported_at,reviewState:!r?'Reported — unverified':r.decision==='verified'?'Verification recorded — reconcile before use':r.decision==='rejected'?'Review rejected':'Review unavailable',reviewedAmount:r?.decision==='verified'?r.verified_usd:null}}),
  cancellations:cancellations.map(c=>({reference:c.request_reference,initiator:c.initiated_by,reason:c.reason,reportedAt:c.reported_at,assessments:rows.assessments.filter(a=>cancellationIds.has(a.cancellation_request_id)&&a.cancellation_request_id===c.id).map(a=>({refund:a.proposed_refund_usd,date:a.assessed_at}))}))
 };
}
async function transactionData(client,inquiry){
 const current=check(await client.from('crm_inquiries').select('id,buyer_id').eq('id',inquiry.id).maybeSingle());
 if(!current||current.buyer_id!==inquiry.buyer_id)throw Error('Inquiry buyer changed. Reopen the inquiry.');
 const scoped=(table,columns,order)=>client.from(table).select(columns).eq('inquiry_id',current.id).eq('buyer_id',current.buyer_id).order(order,{ascending:false}).limit(51).then(check);
 const [quotes,payments,cancellations]=await Promise.all([
  scoped('crm_acquisition_numbered_quotes','id,inquiry_id,buyer_id,quote_number,vehicle,lakache_total_usd,prepared_at','prepared_at'),
  scoped('crm_acquisition_payment_reports','id,inquiry_id,buyer_id,agreement_id,stage,amount_usd,internal_reference,reported_at','reported_at'),
  scoped('crm_acquisition_cancellation_requests','id,inquiry_id,buyer_id,quote_id,request_reference,initiated_by,reason,reported_at','reported_at')
 ]);
 if([quotes,payments,cancellations].some(x=>x.length>50))throw Error('History exceeds this preview limit; use approved staff review before proceeding.');
 const children=(table,columns,key,ids)=>ids.length?client.from(table).select(columns).in(key,ids).limit(201).then(check):Promise.resolve([]);
 const [issuances,agreements,reviews,assessments]=await Promise.all([
  children('crm_acquisition_quote_issuances','quote_id,issued_at,expires_at','quote_id',quotes.map(x=>x.id)),
  children('crm_acquisition_agreement_evidence','id,quote_id,signed_at','quote_id',quotes.map(x=>x.id)),
  children('crm_acquisition_payment_reconciliations','payment_report_id,decision,verified_usd','payment_report_id',payments.map(x=>x.id)),
  children('crm_acquisition_refund_assessments','cancellation_request_id,proposed_refund_usd,assessed_at','cancellation_request_id',cancellations.map(x=>x.id))
 ]);
 if([issuances,agreements,reviews,assessments].some(x=>x.length>200))throw Error('Related history exceeds this preview limit; use approved staff review before proceeding.');
 const latest=check(await client.from('crm_inquiries').select('id,buyer_id').eq('id',inquiry.id).maybeSingle());
 if(!latest||latest.buyer_id!==current.buyer_id)throw Error('Inquiry buyer changed. Reopen the inquiry.');
 return transactionRows({quotes,payments,cancellations,issuances,agreements,reviews,assessments},current);
}

function enabled(){return config.acquisitionEnabled===true&&typeof config.acquisitionOrigin==='string'&&location.origin===config.acquisitionOrigin&&location.protocol==='https:'&&typeof config.url==='string'&&config.url===config.acquisitionProjectUrl}
async function open(client,inquiry,reference){
 if(!enabled()||!inquiry?.buyer_id)return;
 const dialog=node('dialog');dialog.className='acquisition-dialog';dialog.setAttribute('aria-labelledby','acq-title');
 document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
 const msg=node('p',''),content=node('section');msg.setAttribute('role','status');
 const heading=node('header',undefined,'acq-header'),title=node('h2','Vehicle request · '+reference);title.id='acq-title';heading.append(title,button('Close',()=>dialog.close()));dialog.append(heading,msg,content);
 const fail=()=>{if(dialog.isConnected)msg.textContent='Unable to complete this action. Verify CRM migration, administrator access and MFA.'};
 const busy=async(b,fn)=>{b.disabled=true;try{await fn()}catch{fail()}finally{b.disabled=false}};
 const saveForm=(form,fn,label)=>{const b=node('button',label);b.type='submit';form.append(b);form.onsubmit=e=>{e.preventDefault();busy(b,fn)}};
 let request=null,candidates=[],shares=[],feedback=[];
 async function load(){
  if(!dialog.isConnected)return;
  const id=inquiry.id;
  [request,candidates,shares]=await Promise.all([
   client.from('crm_acquisition_requests').select('*').eq('inquiry_id',id).maybeSingle().then(check),
   client.from('crm_acquisition_candidates').select('*').eq('inquiry_id',id).order('created_at').limit(50).then(check),
   client.from('crm_acquisition_shares').select('id,inquiry_id,created_at,expires_at,revoked_at').eq('inquiry_id',id).order('created_at',{ascending:false}).limit(30).then(check)
  ]);
  feedback=shares.length?check(await client.from('crm_acquisition_feedback').select('share_id,candidate_id,response,message,created_at').in('share_id',shares.map(s=>s.id)).order('created_at',{ascending:false}).limit(200)):[];
  if(dialog.isConnected)render();
 }
 function clearNavigation(){heading.querySelector('.acq-navigation')?.remove();heading.classList.remove('acq-has-navigation');dialog.classList.remove('acq-sticky-navigation')}
 function render(){
  content.replaceChildren();clearNavigation();dialog.scrollTop=0;
  if(transactionDashboardEnabled()){const navigation=node('nav',undefined,'acq-navigation');navigation.setAttribute('aria-label','Vehicle request sections');navigation.append(node('span','Recommendations','acq-current'),button('Transaction history',()=>transactionDashboard(),'crm-view-action'));navigation.firstChild.setAttribute('aria-current','page');heading.append(navigation);heading.classList.add('acq-has-navigation');dialog.classList.add('acq-sticky-navigation')}
  const f=node('form',undefined,'acq-form');f.append(node('h3','Consultation and request'));const grid=node('div',undefined,'acq-grid');for(const field of intake)input(grid,field,request?.[field[0]]);f.append(grid);
  saveForm(f,async()=>{const data=collect(f,intake);if(data.year_from!==null&&data.year_to!==null&&data.year_from>data.year_to){msg.textContent='The starting model year must not exceed the ending year.';return}check(await client.from('crm_acquisition_requests').upsert({inquiry_id:inquiry.id,...data},{onConflict:'inquiry_id'}));msg.textContent='Consultation saved.';await load()},'Save consultation');content.append(f);
  if(!request){content.append(node('p','Save the consultation before adding vehicles.'));return}
  const sectionHead=node('div',undefined,'acq-section-head');sectionHead.append(node('h3','Candidate vehicles'),button('Add candidate',()=>candidateForm(null),'crm-primary-action'));content.append(sectionHead);
  const selected=new Set();for(const c of candidates){const row=node('article',undefined,'record'),lab=node('label','Include in customer recommendation');const box=node('input');box.type='checkbox';box.style.width='auto';box.onchange=()=>box.checked?selected.add(c.id):selected.delete(c.id);lab.style.display='flex';lab.style.alignItems='center';lab.style.gap='.5rem';lab.prepend(box);row.append(node('strong',c.vehicle),node('small',[c.source,c.purchase_method,c.vin,c.title_status,c.fuel_type,c.assessment].filter(Boolean).join(' · ')),node('div',c.condition_summary),node('div','Mileage: '+(c.mileage===null?'Unknown':c.mileage+' '+c.mileage_unit)),node('div','Customer notes: '+(c.customer_note||'None')),node('div',['Acquisition estimate','Service fee','Shipping estimate'].map((label,i)=>label+': '+([c.acquisition_estimate,c.service_fee,c.shipping_estimate][i]===null?'Not estimated':c.currency+' '+[c.acquisition_estimate,c.service_fee,c.shipping_estimate][i])).join(' · ')),lab,button('Edit candidate',()=>candidateForm(c)));const gallery=node('div');gallery.style.display='flex';gallery.style.flexWrap='wrap';gallery.style.gap='.5rem';for(const photo of c.photos||[]){if(typeof photo==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)){const im=node('img');im.src=photo;im.alt='Approved candidate photograph';im.style.width='160px';im.style.maxWidth='100%';im.style.objectFit='contain';gallery.append(im)}}row.insertBefore(gallery,lab);if(quoteDraftEnabled())row.append(button('Quotation estimate',()=>quoteDraft(c),'crm-primary-action'));content.append(row)}
  if(!candidates.length)content.append(node('p','No candidate vehicles yet.'));
  const approve=node('label','I reviewed these exact customer-facing details, estimates and photo permissions. This is not a quotation.');const cb=node('input');cb.type='checkbox';cb.style.width='auto';approve.style.display='flex';approve.style.alignItems='center';approve.style.gap='.5rem';approve.prepend(cb);
  const linkOut=node('div');const share=button('Create seven-day recommendation link',()=>busy(share,async()=>{
   if(!cb.checked||selected.size<1||selected.size>8){msg.textContent='Select 1–8 vehicles and confirm review.';return}
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
   check(await client.rpc('crm_acquisition_share',{p_inquiry:inquiry.id,p_candidates:[...selected],p_token:token}));
   const url=new URL('vehicle-recommendations.html',location.href);url.hash=token;
   try{await load()}catch{fail()}if(!dialog.isConnected)return;
   const output=node('input');output.readOnly=true;output.value=url.href;const holder=node('section');holder.append(node('h3','Customer link — copy now'),node('p','Anyone with this link can view the recommendation for seven days. Share only with the intended customer. Earlier links were revoked.'),output,button('Copy link',async()=>{try{await navigator.clipboard.writeText(output.value);msg.textContent='Copied.'}catch{output.select()}}));content.prepend(holder);msg.textContent='Recommendation released.';
  }));
  content.append(approve,share,linkOut,node('h3','Release history and feedback'));
  for(const s of shares){const row=node('article',undefined,'record');row.append(node('strong',new Date(s.created_at).toLocaleString()),node('small',s.revoked_at?'Revoked':Date.parse(s.expires_at)<=Date.now()?'Expired':'Active until '+new Date(s.expires_at).toLocaleString()));if(!s.revoked_at&&Date.parse(s.expires_at)>Date.now()){const rev=button('Revoke link',()=>busy(rev,async()=>{if(!confirm('Revoke this customer link?'))return;check(await client.rpc('crm_acquisition_revoke',{p_share:s.id}));await load()}));row.append(rev)}for(const item of feedback.filter(x=>x.share_id===s.id)){row.append(node('div',(candidates.find(c=>c.id===item.candidate_id)?.vehicle||'Candidate')+' · '+item.response.replaceAll('_',' ')+' · '+new Date(item.created_at).toLocaleString()),node('p',item.message))}content.append(row)}
  content.append(button('Refresh feedback',()=>load().catch(fail)));
 }
 function quoteDraft(c){
  if(!quoteDraftEnabled())return;
  content.replaceChildren();clearNavigation();dialog.scrollTop=0;const f=node('form',undefined,'acq-form');
  f.append(node('h3','Private quotation estimate · '+c.vehicle),node('p','Internal draft only. Not a quotation, invoice, or payment authorization. Lakache Auto manages acquisition, export and shipping within the agreed scope. Destination customs, duties and clearing are customer-arranged and excluded from Lakache Auto charges. Destination local delivery is not included unless separately agreed. Leave unknown costs blank; enter 0 only when confirmed not applicable.'));
  const grid=node('div',undefined,'acq-grid'), controls={};
  for(const [k,label] of quoteLines){
   // Existing acquisition estimate may bundle fees; do not assume it is a vehicle-only purchase price.
   controls[k]=input(grid,[k,label+' (USD)','money'],'');
  }
  controls.shipping_method=input(grid,['shipping_method','Ocean shipping method (staff only)','select',true,Object.keys(shippingMethods)],'shared_container');
  for(const o of controls.shipping_method.options)o.textContent=shippingMethods[o.value];
  controls.shipping_method.addEventListener('change',()=>{controls.shipping_usd.value='';refresh()});
  f.append(node('h4','Lakache Auto estimated charges — excluding destination clearing'),node('p','Container is the standard. Choose another method only when arranged, then enter the confirmed shipping cost. Customers cannot change the method or price.'),grid);
  const destination=node('div',undefined,'acq-grid');
  f.append(node('h4','Customer-arranged destination costs — optional budget planning'),node('p','Customs duties, taxes and port/clearing charges are the customer’s responsibility; local delivery is excluded unless separately agreed. An estimate from an independent agent is not payable to Lakache Auto, and is not guaranteed. After shipment, advise the customer to coordinate with their own qualified clearing agent. Lakache-managed clearing is a future service, not currently offered.'));
  controls.clearing_usd=input(destination,['clearing_usd','Independent agent destination cost estimate (USD, optional)','money']);
  f.append(destination,node('h4','Currency and budget planning'));
  const budgetGrid=node('div',undefined,'acq-grid');
  controls.ngn_per_usd=input(budgetGrid,['ngn_per_usd','NGN per USD (optional)','text',false,14]);controls.ngn_per_usd.inputMode='decimal';
  controls.fx_date=input(budgetGrid,['fx_date','Exchange rate date','date']);controls.fx_source=input(budgetGrid,['fx_source','Exchange rate source','text',false,200]);
  controls.budget_ngn=input(budgetGrid,['budget_ngn','Customer all-in budget (NGN, optional)','money']);
  controls.assumptions=input(budgetGrid,['assumptions','Assumptions, exclusions and fee review (private)','textarea',false,2000]);
  f.append(budgetGrid);
  const feeInfo=node('p'),summary=node('p'),detail=node('p');summary.setAttribute('role','status');
  const values=()=>Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.value.trim()]));
  const feeButton=button('Use suggested fee',()=>{try{const fee=quoteMath(values()).fee;if(fee!==null){controls.service_usd.value=String(fee/100n)+'.'+String(fee%100n).padStart(2,'0');refresh()}}catch{refresh()}});
  function refresh(){
   try{
    const m=quoteMath(values());feeButton.disabled=m.fee===null;
    feeInfo.textContent=m.fee===null?'Service fee requires review: enter a positive vehicle-only purchase price.':'Suggested service fee: '+quoteMoney(m.fee)+' — owner-approved schedule; confirm vehicle-only price.';
    summary.textContent='Known Lakache subtotal: '+quoteMoney(m.subtotal)+' · Estimated Lakache charges (excluding clearing): '+(m.total===null?'Incomplete — unknown included charges remain':quoteMoney(m.total))+(m.ngn===null?'':' · '+quoteMoney(m.ngn,'NGN'));
    detail.textContent='Customer-arranged destination costs: '+quoteMoney(m.clearing)+' · Optional all-in planning estimate (NOT payable to Lakache): '+(m.planningTotal===null?'Incomplete — destination or other costs unknown':quoteMoney(m.planningTotal))+(m.planningNgn===null?'':' · '+quoteMoney(m.planningNgn,'NGN'))+(m.remaining===null?' · All-in budget comparison unavailable until complete costs and dated FX are supplied.':' · '+(m.remaining<0n?'Over budget: ':'Remaining budget: ')+quoteMoney(m.remaining<0n?-m.remaining:m.remaining,'NGN'));
   }catch(e){summary.textContent=e.message;detail.textContent='';feeInfo.textContent='';feeButton.disabled=true}
  }
  f.append(feeInfo,feeButton,summary,detail);f.addEventListener('input',refresh);refresh();
  saveForm(f,async()=>{
   const v=values();quoteMath(v);
   const fx=!!v.ngn_per_usd;if(fx!==!!v.fx_date||fx!==!!v.fx_source){msg.textContent='Enter the rate, date and source together, or leave all three blank.';return}
   if(fx&&v.fx_date>new Date().toISOString().slice(0,10)){msg.textContent='Exchange rate date must not be in the future.';return}
   if(!quoteLines.some(([k])=>v[k]!=='')){msg.textContent='Enter at least one known estimate.';return}
   if(!Object.prototype.hasOwnProperty.call(shippingMethods,v.shipping_method)){msg.textContent='Choose an approved shipping method.';return}
   const row={shipping_method:v.shipping_method,inquiry_id:inquiry.id,candidate_id:c.id,vehicle:c.vehicle,vin:c.vin||'',fx_source:v.fx_source,fx_date:v.fx_date||null,ngn_per_usd:v.ngn_per_usd||null,budget_ngn:v.budget_ngn||null,assumptions:v.assumptions,clearing_usd:v.clearing_usd||null};
   for(const [k] of quoteLines)row[k]=v[k]||null;
   check(await client.from('crm_acquisition_quote_drafts').insert(row));msg.textContent='Private estimate version saved. No customer link or quotation issued.';await history();
  },'Save private estimate version');
  const hist=node('section');content.append(f,button('Back to recommendations',render,'crm-view-action'),hist);
  async function history(){
   const rows=check(await client.from('crm_acquisition_quote_drafts').select('*').eq('inquiry_id',inquiry.id).eq('candidate_id',c.id).order('created_at',{ascending:false}).limit(30));
   if(!hist.isConnected)return;
   hist.replaceChildren(node('h3','Saved estimate versions'));
   if(!rows.length)hist.append(node('p','No estimates saved.'));
   for(const r of rows){
    const card=node('article',undefined,'record'),m=quoteMath(r);
    card.append(node('strong',new Date(r.created_at).toLocaleString()),node('small','Shipping: '+shippingLabel(r.shipping_method)),node('div','Known Lakache subtotal: '+quoteMoney(m.subtotal)),node('div','Lakache charges excluding clearing: '+quoteMoney(m.total)+(m.ngn===null?'':' · '+quoteMoney(m.ngn,'NGN'))),node('div','Customer-arranged destination costs: '+quoteMoney(m.clearing)),node('div','Optional all-in planning estimate (not payable to Lakache): '+quoteMoney(m.planningTotal)+(m.planningNgn===null?'':' · '+quoteMoney(m.planningNgn,'NGN'))));
    card.append(button('Load as new revision',()=>{for(const [k,n] of Object.entries(controls))n.value=k==='shipping_method'?(Object.prototype.hasOwnProperty.call(shippingMethods,r[k])?r[k]:'shared_container'):r[k]??'';if(!r.shipping_method)controls.shipping_usd.value='';refresh();f.scrollIntoView({block:'start'})}));
    try{const copy=prepareQuoteWorkingCopy(r,c,inquiry);card.append(button('Prepare quotation working copy',()=>{try{printQuoteWorkingCopy(copy)}catch(e){msg.textContent=e.message}}));
     if(numberedQuotePreparationEnabled()){
     const reservation=node('p','', 'transaction-state');reservation.setAttribute('role','status');
     const reserve=button('Reserve quotation number',async()=>{
      if(!confirm('Reserve a private quotation number for '+copy.vehicle+' — '+copy.total+'? This does not issue a quotation, contact the customer, or authorize payment.'))return;
      reserve.disabled=true;
      try{const number=await reserveQuoteNumber(client,r,c,inquiry);if(card.isConnected){reservation.textContent=number+' · Number reserved. View transaction history for status.';reserve.textContent='Number reserved';reserve.className='crm-reservation-complete';}}
      catch{if(card.isConnected){reservation.textContent='Reservation could not be confirmed. Check transaction history, then reopen this estimate before retrying.';}}
     },'crm-primary-action');
     card.append(reserve,reservation);
     }
     const p=planQuotePayments(r,'0'),credited=planQuotePayments(r,'250');
     card.append(node('div','Private payment plan — no funds verified: Stage 1 acquisition '+quoteMoney(p.stage1)+'; Stage 2 inland transport '+quoteMoney(p.stage2)+'; Stage 3 shipping '+quoteMoney(p.stage3)+'.'));
     card.append(node('div','If USD 250.00 sourcing payment has actually cleared and been allocated, illustrative Stage 1 balance: '+quoteMoney(credited.stage1)+' (not an extra fee).'));
     if(p.unallocatedOther>0n)card.append(node('small','Other expenses '+quoteMoney(p.unallocatedOther)+' require milestone allocation before a payment request.'));
    }catch(e){card.append(node('small','Quotation preparation blocked: '+e.message));}hist.append(card);
   }
  }
  history().catch(fail);
 }



 async function transactionDashboard(){
  if(!transactionDashboardEnabled())return;
  content.replaceChildren();clearNavigation();dialog.scrollTop=0;
  const panel=node('section',undefined,'transaction-history'),status=node('p','Loading private transaction history…');status.setAttribute('role','status');
  panel.append(node('h3','Customer transaction history'),node('p','Staff-only, read-only preview. Prepared quotes are not offers; payment reports and verification records do not authorize purchases or release funds. No automatic balance, signature confirmation, or refund approval.'),button('Back to recommendations',render,'crm-view-action'),status);
  content.append(panel);
  const date=v=>{const d=new Date(v);return v&&Number.isFinite(d.getTime())?d.toLocaleString():'Not recorded'};
  const amount=v=>{try{return quoteMoney(cents(v))}catch{return 'Amount unavailable'}};
  const section=(title,items,draw)=>{const s=node('section');s.append(node('h4',title));if(!items.length)s.append(node('p','No records in this inquiry.'));else for(const item of items){const card=node('article',undefined,'record');draw(card,item);s.append(card)}panel.append(s)};
  try{
   const data=await transactionData(client,inquiry);
   if(!panel.isConnected)return;
   status.textContent='Read-only records loaded for the current buyer and inquiry.';
   section('Quotations and agreements',data.quotes,(card,q)=>{card.append(node('strong',q.number),node('div',q.vehicle),node('div','Lakache scope: '+amount(q.total)),node('small','Prepared: '+date(q.preparedAt)),node('div',q.issueState,'transaction-state'));if(q.expiresAt)card.append(node('small','Issue window ends: '+date(q.expiresAt)));card.append(node('div',q.agreementState,'transaction-state'));if(q.signedAt)card.append(node('small','Recorded signing date: '+date(q.signedAt)));if(numberedQuoteReviewEnabled()&&q.issueState==='Prepared — not issued')card.append(button('Review numbered quotation',()=>reviewNumberedQuote(q.id),'crm-view-action'))});
   const labels={sourcing:'Sourcing',acquisition:'Acquisition',inland_transport:'Inland transport',export_shipping:'Export & shipping'};
   section('Payment reports',data.payments,(card,p)=>{card.append(node('strong',labels[p.stage]||'Other'),node('small',p.reference+' · '+date(p.reportedAt)),node('div','Reported: '+amount(p.amount)),node('div',p.reviewState,'transaction-state'));if(p.reviewedAmount!==null)card.append(node('small','Recorded verification amount: '+amount(p.reviewedAmount)))});
   section('Cancellation requests and refund assessments',data.cancellations,(card,c)=>{card.append(node('strong',c.reference),node('small',c.initiator+' · '+date(c.reportedAt)),node('p',c.reason),node('div','Request recorded — not cancellation of a commitment.','transaction-state'));if(!c.assessments.length)card.append(node('small','No assessment recorded.'));for(const a of c.assessments)card.append(node('div','Historical proposed refund: '+amount(a.refund)+' · '+date(a.date)+' (not approved or paid)'));});
   panel.append(node('p','Procurement and shipment tracking are not yet connected. Destination customs and clearing remain customer-managed.'));
  }catch(e){if(panel.isConnected)status.textContent='Transaction history unavailable. Verify preview schema, access, or record limits. No payment or cancellation status is assumed.'}
 }

 async function reviewNumberedQuote(quoteId){
  if(!numberedQuoteReviewEnabled())return;
  content.replaceChildren();clearNavigation();
  dialog.scrollTop=0;
  const panel=node('section',undefined,'numbered-review'),status=node('p','Loading numbered quotation…');status.setAttribute('role','status');
  panel.append(button('Back to transaction history',transactionDashboard,'crm-view-action'),node('h3','Numbered quotation review'),status);content.append(panel);
  try{
   const {copy,checks,vehicle,snapshot,raw,paymentPlanSource}=await numberedQuoteReviewData(client,inquiry,quoteId);if(!panel.isConnected)return;
   status.textContent='Prepared — not issued. Internal review only; no customer offer or payment request.';
   const card=node('article',undefined,'record');card.append(node('strong',copy.number),node('div',copy.vehicle),node('small','Prepared: '+new Date(copy.preparedAt).toLocaleString()),node('small','VIN: '+(copy.vin||'Not recorded')),node('small','Shipping: '+copy.shippingMethod));
   const costs=node('dl',undefined,'numbered-review-costs');for(const line of copy.lines)costs.append(node('dt',line.label),node('dd',line.amount));costs.append(node('dt','Total Lakache charges'),node('dd',copy.total));card.append(costs);
   if(copy.fx)card.append(node('p','Indicative conversion: '+copy.fx.amount+' · '+copy.fx.rate+' NGN/USD · '+copy.fx.date));
   card.append(node('p','Destination customs, taxes, port and clearing charges are independently arranged and paid by the customer; local delivery excluded unless separately agreed.'));
   const stages=node('section',undefined,'record');stages.append(node('h4','Proposed staged payments — no credit assumed'));for(const stage of copy.stages)stages.append(node('div',stage.label+': '+stage.amount));if(copy.other)stages.append(node('p','Other expenses awaiting milestone allocation: '+copy.other));stages.append(node('p','No funds verified. Full purchase price, applicable seller fees and service fee must clear before vehicle acquisition.'));
   const readiness=node('section',undefined,'record');readiness.append(node('h4','Pre-issuance review checks'));for(const check of checks)readiness.append(node('p',check.ok?'✓ '+check.label:'Review required — '+check.problem,check.ok?'review-check-ok':'review-check-pending'));
   readiness.append(node('p','Still required: confirm customer identity, vehicle availability and condition, current pricing, applicable terms and approved agreement version. These checks are read-only; no approval is recorded.'),node('p','Issuance disabled. The 48-hour validity period has not started.','review-check-pending'));
   if(snapshot)panel.append(node('p','Reviewed vehicle presentation saved · '+new Date(snapshot.reviewed_at).toLocaleString(),'review-check-ok'));
   if(customerQuotePreviewEnabled())panel.append(button('Preview customer quotation',()=>previewCustomerQuote(quoteId,copy,vehicle,snapshot,raw),'crm-primary-action'));
   panel.append(card,stages,readiness);
   if(qaHandoffEnabled()&&/ — QA ONLY$/.test(copy.vehicle)&&/^0{17}$/.test(copy.vin))panel.append(qaHandoffPanel(copy,snapshot,checks,client,quoteId));
   if(qaHandoffEnabled()&&/ — QA ONLY$/.test(copy.vehicle)&&/^0{17}$/.test(copy.vin))panel.append(persistentPaymentRehearsal(client,quoteId));
   if(qaHandoffEnabled()&&/ — QA ONLY$/.test(copy.vehicle)&&/^0{17}$/.test(copy.vin))panel.append(wireInvoicePractice(client,quoteId));
   if(/QA ONLY$/.test(copy.vehicle)&&/^0{17}$/.test(copy.vin))panel.append(paymentRehearsal(paymentPlanSource));
   panel.append(button('Print internal numbered review / Save as PDF',()=>{try{printQuoteWorkingCopy(copy)}catch(e){msg.textContent=e.message}},'crm-primary-action'));
  }catch{if(panel.isConnected)status.textContent='Numbered quotation review unavailable. Reopen the inquiry and check the current buyer, saved snapshot and access.'}
 }

 function previewCustomerQuote(quoteId,copy,vehicle,snapshot,raw){
  if(!customerQuotePreviewEnabled())return;
  content.replaceChildren();clearNavigation();dialog.scrollTop=0;
  const panel=node('section',undefined,'customer-quote-preview');
  panel.append(button('Back to numbered quotation',()=>reviewNumberedQuote(quoteId),'crm-view-action'),
   node('p',snapshot?'STAFF PREVIEW — NOT ISSUED. Saved vehicle presentation · '+new Date(snapshot.reviewed_at).toLocaleString()+'. Do not send or request payment.':'STAFF PREVIEW — NOT ISSUED. Do not send to a customer or request payment. Review and save the vehicle presentation below.','customer-preview-warning'));
  const document=node('article',undefined,'customer-quote-document');
  const heading=node('div',undefined,'customer-quote-brand');heading.append(node('strong','LAKACHE AUTO'),node('small','Vehicle acquisition & export services'));
  document.append(heading,node('h3','Your vehicle quotation'),node('p',copy.number+' · Prepared '+new Date(copy.preparedAt).toLocaleDateString(),'customer-quote-meta'));
  const hero=node('section',undefined,'customer-quote-hero');
  const gallery=node('div',undefined,'customer-quote-gallery');
  if(vehicle?.photos.length){
   const main=node('img');main.src=vehicle.photos[0];main.alt=copy.vehicle+' — photo 1';gallery.append(main);
   if(vehicle.photos.length>1){const thumbs=node('div',undefined,'customer-quote-thumbnails');vehicle.photos.forEach((photo,i)=>{const b=node('button',undefined,'customer-quote-thumbnail');b.type='button';b.setAttribute('aria-label','Show vehicle photo '+(i+1));b.setAttribute('aria-pressed',String(i===0));const im=node('img');im.src=photo;im.alt='';b.append(im);b.onclick=()=>{main.src=photo;main.alt=copy.vehicle+' — photo '+(i+1);for(const x of thumbs.querySelectorAll('button'))x.setAttribute('aria-pressed',String(x===b))};thumbs.append(b)});gallery.append(thumbs)}
  }else gallery.append(node('p','Vehicle photos not available for preview.','customer-quote-placeholder'));
  const details=node('div',undefined,'customer-quote-details');details.append(node('h4',copy.vehicle));
  if(copy.vin)details.append(node('p','VIN: '+copy.vin,'customer-quote-meta'));
  if(vehicle?.mileage)details.append(node('p','Mileage: '+vehicle.mileage));
  if(vehicle?.titleStatus)details.append(node('p','Title status: '+vehicle.titleStatus));
  if(vehicle?.condition)details.append(node('p',vehicle.condition));
  if(vehicle)details.append(node('small',snapshot?'Saved vehicle details — availability and condition still require final verification.':'Current candidate details — pending final verification.'));
  const price=node('div',undefined,'customer-quote-price');price.append(node('span',vehicle?.purchaseMethod==='auction_bid'?'Estimated maximum to Lakache Auto':'Total to Lakache Auto'),node('strong',copy.total));
  if(copy.fx)price.append(node('span','Approx. '+copy.fx.amount+' · rate dated '+copy.fx.date));
  details.append(price,node('p','Destination customs and clearing are not included. No payment is due on this unissued preview.'));
  hero.append(gallery,details);document.append(hero);
  const featureSection=node('section',undefined,'customer-quote-block');featureSection.append(node('h4','Vehicle features and options'));
  if(vehicle?.features.length){for(const feature of vehicle.features){const info=node('details',undefined,'customer-quote-feature');info.append(node('summary',feature.label),node('p',feature.detail));featureSection.append(info)}}
  else featureSection.append(node('p','Additional features have not been verified for this vehicle.'));
  document.append(featureSection);
  const costs=node('section',undefined,'customer-quote-block');costs.append(node('h4','What is included'));
  const dl=node('dl',undefined,'numbered-review-costs');for(const line of copy.lines)dl.append(node('dt',vehicle?.purchaseMethod==='auction_bid'&&line.label==='Vehicle purchase'?'Approved maximum vehicle bid':line.label),node('dd',line.amount));dl.append(node('dt',vehicle?.purchaseMethod==='auction_bid'?'Estimated maximum to Lakache Auto':'Total to Lakache Auto'),node('dd',copy.total));costs.append(dl);document.append(costs);
  const steps=node('section',undefined,'customer-quote-block');steps.append(node('h4','How you pay'),node('p','Pay in stages, not all at once. No sourcing credit is assumed in these amounts.'));
  const stageNames=[vehicle?.purchaseMethod==='buy_now'?'Before we buy the vehicle':'Before we buy or bid on the vehicle','Before inland transportation','Before international shipping'];
  copy.stages.forEach((stage,i)=>{const r=node('div',undefined,'customer-quote-stage');const desc=node('div');desc.append(node('strong',stageNames[i]),node('small',i===0?(vehicle?.purchaseMethod==='auction_bid'?'Approved maximum vehicle bid, seller fees and Lakache service fee':'Full vehicle price, seller fees and Lakache service fee'):i===1?'Transport within the United States':'Ocean shipping'));r.append(desc,node('strong',stage.amount));steps.append(r)});
  if(copy.other)steps.append(node('p','Other expenses awaiting milestone allocation: '+copy.other,'review-check-pending'));
  steps.append(node('p',vehicle?.purchaseMethod==='auction_bid'?'Funds for the full approved maximum vehicle bid, applicable seller fees and service fee must clear before any bid. We will not bid above the agreed maximum. The final winning price may be lower.':'The full required acquisition amount must clear before any purchase or bid. No commitment is made on a reported or pending payment.'));
  steps.append(node('p','If you have paid an agreed sourcing fee, it is credited once against the service fee after we verify and allocate the payment.'));document.append(steps);
  const excluded=node('section',undefined,'customer-quote-block');excluded.append(node('h4','What you arrange separately'),node('p','Destination customs, duties, taxes, and port or clearing charges are paid directly to your independent clearing agent. Local delivery is excluded unless separately agreed. We will notify you when your vehicle ships.'));document.append(excluded);
  const next=node('section',undefined,'customer-quote-block customer-quote-next');next.append(node('h4','What happens next'),node('p','Once the formal quotation is issued, review it, accept it, and sign your service agreement. We will explain the first payment and confirm it has cleared before buying or bidding on the vehicle.'),node('p','Formal quotations are valid for 48 hours after issue, subject to vehicle availability. This preview is not issued; the validity period has not started.'));document.append(next);
  panel.append(document);
  if(!snapshot&&raw&&vehicle){
   const review=node('section',undefined,'record customer-quote-confirm');
   review.append(node('h4','Save reviewed vehicle presentation'),node('p','This permanently saves the exact vehicle details and photos for this quotation number. Changes to vehicle details, features, purchase method or photos require a new quotation revision. It does not issue the quotation or approve payment.'));
   const label=node('label',undefined,'customer-quote-review-consent'),consent=node('input');consent.type='checkbox';label.append(consent,node('span','I reviewed these details, purchase method, listed features, all photos and photo permissions.'));
   const feedback=node('p');feedback.setAttribute('role','status');
   const save=button('Save reviewed presentation',async()=>{
    if(!consent.checked)return;
    save.disabled=true;feedback.textContent='Saving reviewed presentation…';
    try{
     check(await client.from('crm_acquisition_customer_quote_snapshots').insert({quote_id:quoteId,vehicle_details:raw}));
     if(panel.isConnected)await reviewNumberedQuote(quoteId);
    }catch{if(panel.isConnected){feedback.textContent='Unable to save. Details may have changed or a copy already exists. Return to numbered quotation and reopen the preview.';}}
   },'crm-primary-action');
   save.disabled=true;consent.onchange=()=>{save.disabled=!consent.checked};review.append(label,save,feedback);panel.append(review);
  }else if(snapshot)panel.append(node('p','Reviewed presentation saved. To change vehicle details or photos, prepare a new quotation revision.','customer-preview-warning'));
  content.append(panel);
 }

 function candidateForm(c){
  content.replaceChildren();clearNavigation();dialog.scrollTop=0;const f=node('form',undefined,'acq-form');f.append(node('h3',c?'Edit candidate':'Add candidate'));const publicFields=node('div',undefined,'acq-grid'),privateFields=node('div',undefined,'acq-grid');for(const field of fields){const privateField=['listing_url','private_note','confidential_cost','referral_compensation'].includes(field[0]);input(privateField?privateFields:publicFields,field,c?.[field[0]]??(field[0]==='currency'?'USD':field[0]==='assessment'?'Pending assessment':''));}f.append(node('h4','Customer-facing details'),publicFields);
  const featureArea=node('section',undefined,'record');featureArea.append(node('h4','Verified vehicle features and options'),node('p','Enter only equipment confirmed for this specific vehicle. One feature | plain-language description per line (up to 24). Leave blank if not verified.'));
  const featureInput=input(featureArea,['vehicle_features_text','Feature | description','textarea',false,12000],safeVehicleFeatures(c?.vehicle_features).map(x=>x.label+' | '+x.detail).join('\n'));featureInput.placeholder='Heated front seats | Warm the front seats in cold weather';featureInput.rows=5;
  const featureConfirm=node('label',undefined,'customer-quote-review-consent'),verified=node('input');verified.type='checkbox';featureConfirm.append(verified,node('span','I verified each listed feature for this specific vehicle.'));featureArea.append(featureConfirm);f.append(featureArea);
  f.append(node('h4','Private staff details — never shared'),privateFields);
  const lab=node('label','Approved photos (up to 3; replaces existing photos if selected)'),file=node('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';file.multiple=true;lab.append(file);f.append(lab);const remove=node('label','Clear saved photos'),clear=node('input');clear.type='checkbox';clear.style.width='auto';remove.prepend(clear);f.append(remove);
  saveForm(f,async()=>{
   const data=collect(f,fields);try{data.vehicle_features=parseVehicleFeatures(featureInput.value,verified.checked)}catch(error){msg.textContent=error.message;return}let u;try{u=new URL(data.listing_url)}catch{msg.textContent='Enter an HTTPS listing URL.';return}
   if(u.protocol!=='https:'||u.username||u.password){msg.textContent='Use an HTTPS listing URL without credentials.';return}data.vin=data.vin.toUpperCase();data.currency=data.currency.toUpperCase();
   if(file.files.length>3){msg.textContent='Maximum 3 photos.';return}
   data.photos=file.files.length?await Promise.all(Array.from(file.files,picture)):clear.checked?[]:c?.photos||[];
   data.inquiry_id=inquiry.id;
   check(await (c?client.from('crm_acquisition_candidates').update(data).eq('id',c.id).eq('inquiry_id',inquiry.id):client.from('crm_acquisition_candidates').insert(data)));
   msg.textContent='Candidate saved. Existing shared snapshots are unchanged; revoke or release again if needed.';await load();
  },'Save candidate');content.append(f,button('Cancel',render));
 }
 try{
  const assurance=check(await client.auth.mfa.getAuthenticatorAssuranceLevel());
  if(assurance.currentLevel==='aal2'){await load();return}
  const factors=check(await client.auth.mfa.listFactors());const factor=factors.totp.find(x=>x.status==='verified');
  if(!factor){msg.textContent='A verified authenticator is required. Contact the CRM owner to enroll MFA before using this module.';return}
  const form=node('form');const code=input(form,['code','Authenticator code','text',true,6]);code.inputMode='numeric';code.pattern='[0-9]{6}';code.autocomplete='one-time-code';
  saveForm(form,async()=>{try{check(await client.auth.mfa.challengeAndVerify({factorId:factor.id,code:code.value}));}finally{code.value=''}await load()},'Verify MFA');content.append(form);
 }catch{fail()}
}
function mfaSetupEnabled(){return config.staffMfaEnrollmentEnabled===true&&typeof config.acquisitionOrigin==='string'&&location.origin===config.acquisitionOrigin&&location.protocol==='https:'&&/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.url||'')&&config.url===config.acquisitionProjectUrl}
async function setupMfa(client){
 if(!mfaSetupEnabled()||document.getElementById('crm-mfa-enrollment'))return;
 const dialog=node('dialog');dialog.id='crm-mfa-enrollment';dialog.className='acquisition-dialog';dialog.setAttribute('aria-labelledby','crm-mfa-title');
 const title=node('h2','Set up administrator authenticator');title.id='crm-mfa-title';
 const status=node('p','Checking account…');status.setAttribute('role','status');const area=node('section');
 let factorId=null,busy=false;const close=button('Close',()=>{if(!busy){area.replaceChildren();dialog.close()}});
 dialog.append(title,status,area,close);document.body.append(dialog);dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});dialog.addEventListener('close',()=>{area.replaceChildren();dialog.remove()},{once:true});dialog.showModal();
 async function member(){const {user}=check(await client.auth.getUser());if(!user)throw Error();const a=check(await client.from('crm_admins').select('user_id').eq('user_id',user.id).maybeSingle());if(!a||a.user_id!==user.id)throw Error();return user}
 async function run(fn){if(busy)return;busy=true;close.disabled=true;try{await fn()}catch{if(dialog.isConnected)status.textContent='Unable to complete this step. Check your session and try again.'}finally{busy=false;close.disabled=false}}
 await run(async()=>{
  const user=await member();const factors=check(await client.auth.mfa.listFactors());
  if(!dialog.isConnected)return;
  if((factors.totp||[]).some(f=>f.status==='verified')){status.textContent='An authenticator is already verified. No changes were made.';return}
  if((factors.all||[]).some(f=>f.status==='unverified')){status.textContent='An unfinished enrollment exists. Ask the CRM owner to review it before trying again.';return}
  status.textContent='Signed in as '+(user.email||'administrator')+'. Set up your own authenticator only.';
  const start=button('Begin authenticator setup',()=>run(async()=>{
   await member();const enrolled=check(await client.auth.mfa.enroll({factorType:'totp',friendlyName:'Lakache Auto CRM'}));factorId=enrolled.id;
   start.disabled=true;area.replaceChildren();
   if(!factorId||!enrolled.totp?.secret)throw Error();
   status.textContent='Add this account in your authenticator app using the setup key. Keep it private.';
   const secret=node('code',enrolled.totp.secret);secret.style.overflowWrap='anywhere';
   const form=node('form');const code=input(form,['code','Six-digit authenticator code','text',true,6]);code.inputMode='numeric';code.pattern='[0-9]{6}';code.autocomplete='one-time-code';
   const verify=node('button','Verify and finish');verify.type='submit';form.append(verify);
   form.onsubmit=e=>{e.preventDefault();run(async()=>{verify.disabled=true;try{await member();check(await client.auth.mfa.challengeAndVerify({factorId,code:code.value}));const assurance=check(await client.auth.mfa.getAuthenticatorAssuranceLevel());if(assurance.currentLevel!=='aal2')throw Error();area.replaceChildren();factorId=null;status.textContent='Authenticator verified. Your current session has MFA enabled.'}finally{code.value='';verify.disabled=false}})};
   const cancel=button('Discard this unfinished setup',()=>run(async()=>{if(!factorId)return;await member();const latest=check(await client.auth.mfa.listFactors());if((latest.totp||[]).some(f=>f.id===factorId&&f.status==='verified'))throw Error();check(await client.auth.mfa.unenroll({factorId}));factorId=null;area.replaceChildren();status.textContent='Unfinished authenticator removed. Close and reopen to start again.'}));
   area.append(secret,form,cancel,node('p','Closing without verifying or discarding may leave an unfinished enrollment.'));
  }));area.append(start);
 });
}

// Private finance dashboard; exact preview host and project only. No accounting provider or live bank calls.
function wireAccountingEnabled(){
 return location.origin==='https://crm-preview.lakacheautos.com' && config.url==='https://wxaktlpviyzwxhfqsexq.supabase.co' && qaHandoffEnabled();
}
function practiceCsv(rows){
 const cell=v=>{let s=String(v??'');if(/^[\s]*[=+\-@]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 return rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
function accountingCsv(snapshot,kind,batchId){
 const common=['practice_only','division','currency','batch_id'];
 const start=['YES','Lakache Auto','USD',batchId],money=v=>Number(v??0).toFixed(2);
 if(kind==='receipts')return practiceCsv([common.concat(['receipt_number','invoice_number','quotation_number','inquiry_reference','milestone','bank_credit_date','bank_credit_reference','matched_cash_usd','reviewed_at']),
 ...snapshot.reports.filter(r=>r.decision==='matched'&&r.receipt_number).map(r=>start.concat([r.receipt_number,r.invoice_number,r.quote_number,r.inquiry_reference,r.stage,r.bank_date,r.bank_ref,money(r.bank_amount),r.reviewed_at]))]);
 if(kind==='receivables')return practiceCsv([common.concat(['invoice_number','quotation_number','inquiry_reference','vehicle','prepared_at','signature_current','state','vehicle_purchase_usd','seller_fees_usd','service_fee_usd','inland_usd','shipping_usd','invoice_total_usd','bank_matched_usd','outstanding_usd','acquisition_expected_usd','acquisition_matched_usd','inland_matched_usd','shipping_matched_usd','pending_reported_usd','rejected_reported_usd']),
 ...snapshot.invoices.map(i=>start.concat([i.invoice_number,i.quote_number,i.inquiry_reference,i.vehicle,i.created_at,i.signature_current,i.state,money(i.purchase_usd),money(i.seller_usd),money(i.service_usd),money(i.inland_usd),money(i.shipping_usd),money(i.total_usd),money(i.matched_usd),money(i.outstanding_usd),money(i.acquisition_usd),money(i.acquisition_matched_usd),money(i.inland_matched_usd),money(i.shipping_matched_usd),money(i.pending_usd),money(i.rejected_usd)]))]);
 if(kind==='exceptions')return practiceCsv([common.concat(['transfer_reference','invoice_number','quotation_number','inquiry_reference','milestone','transfer_date','reported_usd','status','reason','reported_at','reviewed_at','matched_cash_usd']),
 ...snapshot.reports.filter(r=>r.decision!=='matched').map(r=>start.concat([r.transfer_ref,r.invoice_number,r.quote_number,r.inquiry_reference,r.stage,r.transfer_date,money(r.amount_usd),r.decision,r.reason,r.reported_at,r.reviewed_at,'0.00']))]);
 throw Error('Invalid export kind');
}
function openWireAccounting(client){
 if(!wireAccountingEnabled()||document.getElementById('qa-finance-dialog'))return;
 const dialog=node('dialog',undefined,'acquisition-dialog');dialog.id='qa-finance-dialog';dialog.setAttribute('aria-labelledby','qa-finance-title');
 const title=node('h2','Finance and accounting — staging');title.id='qa-finance-title';
 const status=node('p','Checking owner MFA and the practice finance ledger…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const area=node('section');area.id='qa-finance-content';area.style.overflowWrap='anywhere';area.style.minWidth='0';
 let busy=false,importState=null,financeDocs=null,handoff=null;
 const close=button('Close finance',()=>dialog.close(),'crm-view-action');
 const refresh=button('Refresh finance ledger',()=>run(),'crm-view-action');
 dialog.append(title,node('p','STAGING ONLY — Synthetic, non-binding invoices and simulated bank credits. No actual money, revenue recognition, external accounting posting or purchase authorization. Receipt emails are controlled test messages only.'),close,refresh,status,area);document.body.append(dialog);
 dialog.addEventListener('close',()=>{area.replaceChildren();dialog.remove()},{once:true});dialog.showModal();
 const usd=v=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(v??0));
 const stage={acquisition:'Vehicle acquisition and service',inland_transport:'Inland transportation',export_shipping:'Export shipping'};
 const reason={not_received:'Credit not received',amount_mismatch:'Amount mismatch',duplicate_reference:'Duplicate reference',other_discrepancy:'Other discrepancy'};
 const fmtDate=v=>v?new Date(v).toLocaleString():'Not reviewed';
 function box(){const b=node('section',undefined,'record');b.style.minWidth='0';b.style.overflowWrap='anywhere';return b;}
 function grid(){const g=node('div');g.style.display='grid';g.style.gridTemplateColumns='repeat(auto-fit,minmax(min(100%, 215px),1fr))';g.style.gap='12px';return g;}
 function metric(g,label,value,desc){const b=box(),strong=node('strong',value);strong.style.fontSize='1.35rem';b.append(node('p',label),strong,node('p',desc));g.append(b);}
 async function run(action='read',args={}){
  if(busy)return;busy=true;refresh.disabled=true;for(const b of area.querySelectorAll('button,input'))b.disabled=true;
  status.textContent='Checking finance ledger…';
  try{
   const d=check(await client.rpc('crm_qa_wire_accounting',{p_action:action,...args}));
   if(!dialog.isConnected)return;
   if(d?.practice!==true||d.authorization!==false||d.snapshot?.practice!==true||d.snapshot?.authorization!==false||d.snapshot?.schema_version!==1)throw Error();
   const imp=check(await client.rpc('crm_qa_wire_accounting_import',{p_action:'read'}));if(!dialog.isConnected)return;if(imp?.practice!==true||imp?.authorization!==false||imp?.external_posted!==false)throw Error();importState=imp.state;
   financeDocs=null;handoff=null;
   if(action!=='batch'){try{const h=check(await client.rpc('crm_qa_wire_finance_handoff'));if(h?.practice===true&&h.authorization===false&&h.external_posted===false&&h.mapping_approved===false)handoff=h;}catch{}}
   if(action!=='batch'){try{const fd=check(await client.rpc('crm_qa_wire_finance_documents',{p_action:'read'}));if(fd?.practice===true&&fd.authorization===false&&JSON.stringify(fd.totals)===JSON.stringify(d.snapshot.totals))financeDocs=fd;}catch{}}
   if(!dialog.isConnected)return;
   render(d,action==='batch');
   status.textContent=action==='export'?'Practice export batch prepared. Nothing has been posted or sent.':action==='batch'?'Historical immutable practice snapshot. Refresh to review the current ledger.':'Owner finance ledger loaded. No actual funds or revenue recorded.';
  }catch{if(dialog.isConnected){area.replaceChildren();status.textContent='Finance unavailable. Active owner MFA is required; refresh to check for changed records or a stale export. No export or payment is assumed.';}}
  finally{busy=false;refresh.disabled=false;}
 }
 async function importBatch(d,historical){
  if(busy||!d.batch)return;busy=true;refresh.disabled=true;for(const b of area.querySelectorAll('button,input'))b.disabled=true;
  status.textContent='Rehearsing duplicate-safe accounting intake…';
  try{
   const imp=check(await client.rpc('crm_qa_wire_accounting_import',{p_action:'import',p_batch:d.batch.id,p_attested:true}));
   if(!dialog.isConnected)return;
   if(imp?.practice!==true||imp?.authorization!==false||imp?.external_posted!==false||!imp.run)throw Error();
   importState=imp.state;render(d,historical);
   status.textContent=imp.run.replayed?'Batch already rehearsed — no duplicate receipts added.':'Practice import complete: '+imp.run.new_receipts+' new receipt(s), '+imp.run.existing_receipts+' existing receipt(s) skipped. No external posting.';
  }catch{if(dialog.isConnected){render(d,historical);status.textContent='Practice import unavailable. Refresh and verify current receipt evidence. No external posting.';}}
  finally{busy=false;refresh.disabled=false;}
 }
 async function downloadFinance(number,control){
  if(busy||!dialog.isConnected)return;control.disabled=true;
  try{const v=check(await client.rpc('crm_qa_wire_finance_documents',{p_action:'download',p_document:number}));if(!dialog.isConnected)return;if(v?.practice!==true||v.authorization!==false||v.number!==number||!/^[A-Z0-9-]+\.pdf$/.test(v.filename))throw Error();
   const bytes=Uint8Array.from(atob(v.base64.replace(/\s/g,'')),x=>x.charCodeAt(0));const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');if(digest!==v.sha256)throw Error();if(!dialog.isConnected)return;const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));const a=document.createElement('a');a.href=url;a.download=v.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);status.textContent='Verified practice PDF download requested.';
  }catch{if(dialog.isConnected)status.textContent='Practice document unavailable. Refresh finance and try again.';}finally{control.disabled=false;}
 }
 function render(d,historical){
  area.replaceChildren();const s=d.snapshot,t=s.totals;
  const metrics=grid();metric(metrics,'Practice invoice total',usd(t.invoice_usd),t.invoice_count+' synthetic invoice(s)');metric(metrics,'Independently matched cash',usd(t.matched_usd),s.receipt_count+' simulated receipt(s)');metric(metrics,'Outstanding practice balance',usd(t.outstanding_usd),'Not actual accounts receivable');metric(metrics,'Awaiting owner bank review',usd(t.pending_usd),t.pending_count+' pending report(s) — excluded from matched');metric(metrics,'Rejected transfer reports',usd(t.rejected_usd),t.rejected_count+' discrepancy report(s) — no receipt');metric(metrics,'Signature review hold',String(t.held_count),'Do not progress held quotations');
  area.append(metrics,node('p','Only the wire invoice ledger is counted. Older operational practice payments, hypothetical vehicle costs and service fees are not cash or revenue. Never post synthetic records to production books.'));
  const queue=box();queue.append(node('h3','Manual owner reconciliation queue'));
  const pending=s.reports.filter(r=>r.decision==='pending'),rejected=s.reports.filter(r=>r.decision==='rejected');
  if(!pending.length)queue.append(node('p','No transfers awaiting bank confirmation.'));
  for(const r of pending){const b=box();b.append(node('strong',r.transfer_ref),node('p',usd(r.amount_usd)+' · '+stage[r.stage]),node('p','Inquiry '+r.inquiry_reference+' · '+r.quote_number),node('p','Open this inquiry → Recommendations → Transaction history → Review numbered quotation. Match the independently observed simulated bank credit there. No receipt until exact owner match.'));queue.append(b);}
  for(const r of rejected){const b=box();b.append(node('strong','Not confirmed — '+(reason[r.reason]||'Discrepancy')),node('p',r.transfer_ref+' · '+usd(r.amount_usd)),node('p','Inquiry '+r.inquiry_reference+' · '+r.quote_number));queue.append(b);}
  area.append(queue);

  if(!historical){
   const rc=box();rc.append(node('h3','Transaction reconciliation exceptions'),node('p','Owner only — record independently reviewed synthetic discrepancies. An unresolved case holds new transfer reporting, bank matching and operational progression, but never changes existing matched cash or receipts. No refund or reversal is executed.'));
   const body=node('div'),notice=node('p','Loading exception register…');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');rc.append(notice,body);area.append(rc);
   const categories={short_credit:'Short credit',overpayment:'Overpayment',bank_fee:'Bank fee',currency_mismatch:'Currency mismatch',duplicate_credit:'Duplicate bank credit',reversal:'Bank reversal',refund_request:'Refund request',cancellation:'Cancellation',other:'Other discrepancy'};
   function field(parent,label,control){const wrap=node('label');wrap.style.display='grid';wrap.style.gap='5px';wrap.style.marginBottom='10px';control.style.maxWidth='100%';control.style.minWidth='0';control.style.boxSizing='border-box';wrap.append(node('strong',label),control);parent.append(wrap);return control;}
   function select(items){const ctl=node('select');for(const [v,l] of items){const o=node('option',l);o.value=v;ctl.append(o);}return ctl;}
   function evidence(){const i=node('input');i.type='text';i.placeholder='QA-EXC-…';i.maxLength=47;i.autocomplete='off';i.value='QA-EXC-'+crypto.randomUUID().slice(0,8).toUpperCase();return i;}
   function confirmBox(parent,label){const ctl=node('input');ctl.type='checkbox';const wrap=node('label');wrap.style.display='flex';wrap.style.alignItems='flex-start';wrap.style.gap='10px';wrap.style.margin='12px 0';wrap.append(ctl,node('span',label));parent.append(wrap);return ctl;}
   let recBusy=false;
   const key=()=>crypto.randomUUID();
   async function reconcile(params={p_action:'read'},success=''){
    if(recBusy||!rc.isConnected)return;recBusy=true;
    const controls=[...body.querySelectorAll('button,input,select')];controls.forEach(x=>x.disabled=true);notice.textContent='Checking owner reconciliation register…';
    try{const d=check(await client.rpc('crm_qa_wire_reconciliation',params));if(!rc.isConnected)return;if(d?.practice!==true||d.authorization!==false||d.ledger_changed!==false||!Array.isArray(d.cases)||!Array.isArray(d.reports))throw Error();
     body.replaceChildren();
     const hold=node('strong',d.hold_count?d.hold_count+' invoice(s) on reconciliation hold — DO NOT confirm new transfers':'No unresolved reconciliation holds');hold.style.color=d.hold_count?'#a31515':'#146334';hold.style.display='block';hold.style.marginBottom='12px';body.append(hold);
     if(d.reports.length){const form=box();form.append(node('h4','Open a practice exception'));const report=field(form,'Transfer report',select(d.reports.map(r=>[r.id,r.reference+' — '+usd(r.amount)+' ('+r.decision+')'])));const category=field(form,'Exception type',select(Object.entries(categories)));const amount=node('input');amount.type='number';amount.min='0';amount.max='999999999';amount.step='0.01';amount.placeholder='Optional for non-amount issues';field(form,'Observed credit / fee amount (not posted)',amount);const currency=field(form,'Observed currency',select(['USD','CAD','GBP','EUR','NGN','OTHER'].map(v=>[v,v])));const ref=field(form,'Synthetic evidence reference',evidence());const att=confirmBox(form,'I independently reviewed the synthetic evidence. I understand this opens a hold, not a payment or refund.');let requestKey=key();
      form.append(button('Open reconciliation case',()=>{if(!att.checked){notice.textContent='Confirm independent review first.';return;}if(amount.value!==''&&!amount.checkValidity()){notice.textContent='Enter a valid observed amount.';return;}reconcile({p_action:'open',p_report:report.value,p_category:category.value,p_observed:amount.value===''?null:Number(amount.value),p_currency:currency.value,p_evidence:ref.value,p_key:requestKey,p_attested:true},'Case recorded. New reporting and matching held. No ledger change.');},'crm-primary-action'));body.append(form);}
     for(const c of d.cases){const b=box();b.append(node('h4',categories[c.category]||c.category),node('strong',c.status==='closed_no_change'?'Closed — no ledger change':c.status==='escalated'?'Escalated — HOLD remains':'Open — HOLD'),node('p',c.reference),node('p',c.transfer_ref+' · reported '+usd(c.reported)+' · matched '+usd(c.bank_matched)),node('p','Observed: '+(c.observed==null?'Not amount-specific':c.currency+' '+Number(c.observed).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}))),node('p','Evidence '+c.evidence+' · '+fmtDate(c.opened_at)));
      for(const e of c.events)b.append(node('p',(e.disposition==='escalated'?'Escalated':'Closed without change')+' · '+e.evidence+' · '+fmtDate(e.at)));
      if(c.status!=='closed_no_change'){const ev=field(b,'New review evidence reference',evidence()),att=confirmBox(b,'I reviewed the evidence. Closing is permitted only if no ledger correction, refund or reversal is required. Escalation keeps the hold.');let escalationKey=key(),closeKey=key();
       const act=(p_disposition,p_key)=>{if(!att.checked){notice.textContent='Confirm independent review first.';return;}reconcile({p_action:'resolve',p_case:c.id,p_disposition,p_key,p_evidence:ev.value,p_attested:true},p_disposition==='escalated'?'Escalated. Hold retained; no ledger change.':'Closed without ledger change. Other unresolved cases may still hold the invoice.');};
       if(c.status==='open')b.append(button('Escalate — keep hold',()=>act('escalated',escalationKey),'crm-view-action'));b.append(button('Close — no correction required',()=>act('closed_no_change',closeKey),'crm-view-action'));}
      body.append(b);
     }
     if(!d.cases.length)body.append(node('p','No exceptions recorded.'));
     notice.textContent=success||'Owner reconciliation register loaded.'; if(params.p_action!=='read')correct();
    }catch(err){if(rc.isConnected){notice.textContent='Reconciliation request unavailable or invalid. Check required amount, review attestation, QA evidence, duplicate case or owner MFA. No ledger changes assumed.';controls.forEach(x=>x.disabled=false);}}
    finally{recBusy=false;}
   }

   const corrections=box(); corrections.append(node('h3','Owner correction and refund review'),node('p','Practice only. Start with an open reversal or refund-request exception on an independently matched receipt. Review approval is not a bank refund, payment reversal or accounting posting. Original PDF receipts and confirmed cash remain unchanged.'));
   const cstatus=node('p','Loading correction review…'),cbody=node('div');cstatus.setAttribute('role','status');cstatus.setAttribute('aria-live','polite');
   corrections.append(button('Refresh correction review',()=>correct(),'crm-view-action'),cstatus,cbody);area.append(corrections);
   const corRef=()=>{const ctl=node('input');ctl.type='text';ctl.maxLength=47;ctl.placeholder='QA-COR-…';ctl.autocomplete='off';ctl.value='QA-COR-'+crypto.randomUUID().slice(0,8).toUpperCase();return ctl;};
   const kindLabel=v=>v==='refund_request'?'Refund request':'Bank reversal';
   const statusLabel=v=>({proposed:'Proposed — financial HOLD',approved_review_only:'Approved for review only — financial HOLD remains',declined:'Declined — exception still needs review',withdrawn:'Review withdrawn — exception still needs review'}[v]||v);
   let corBusy=false;
   async function correct(params={p_action:'read'},success=''){
    if(corBusy||!corrections.isConnected)return;corBusy=true; const ctls=[...corrections.querySelectorAll('button,input,select')];ctls.forEach(x=>x.disabled=true);cstatus.textContent='Checking correction review…';
    try{const d=check(await client.rpc('crm_qa_wire_correction',params));if(!corrections.isConnected)return;if(d?.practice!==true||d.authorization!==false||d.ledger_changed!==false||d.settlement_executed!==false||!Array.isArray(d.proposals)||!Array.isArray(d.candidates))throw Error();
     cbody.replaceChildren();
     if(d.candidates.length){const f=box();f.append(node('h4','Propose a correction review'));const choice=field(f,'Open exception / original receipt',select(d.candidates.map(c=>[c.case_id,kindLabel(c.kind)+' · '+c.transfer+' · '+usd(c.amount)])));const amount=node('input');amount.type='number';amount.step='0.01';amount.min='0.01';amount.required=true;field(f,'Proposed review amount (USD)',amount);const limit=()=>{const c=d.candidates.find(x=>x.case_id===choice.value);amount.max=String(c.amount);amount.value='';amount.placeholder='Maximum '+usd(c.amount);};choice.addEventListener('change',limit);limit();const ref=field(f,'Independent synthetic evidence reference',corRef());const att=confirmBox(f,'I reviewed the original bank match and evidence. This records a review only, not a transfer or a ledger correction.');const requestKey=key();
      f.append(button('Create correction proposal',()=>{if(!att.checked||!amount.checkValidity()||!amount.value){cstatus.textContent='Enter a valid amount and confirm review first.';return;}correct({p_action:'propose',p_case:choice.value,p_amount:Number(amount.value),p_evidence:ref.value,p_key:requestKey,p_attested:true},'Correction review proposed. Financial hold retained. No funds moved.');},'crm-primary-action'));cbody.append(f);
     }else cbody.append(node('p','No eligible open reversal or refund-request exceptions. Open one against a matched receipt above and refresh this review.'));
     for(const p of d.proposals){const b=box();b.append(node('h4',kindLabel(p.kind)),node('strong',statusLabel(p.status)),node('p','Original receipt: '+p.receipt),node('p','Proposed review amount: '+usd(p.amount)),node('p','Evidence '+p.evidence+' · '+fmtDate(p.proposed_at)));
      for(const e of p.events)b.append(node('p',statusLabel(e.decision)+' · '+e.evidence+' · '+fmtDate(e.at)));
      if(p.status==='proposed'||p.status==='approved_review_only'){const ev=field(b,'New independent review reference',corRef()),att=confirmBox(b,'I independently reviewed this proposal. No actual bank movement or accounting settlement has occurred.');const k1=key(),k2=key();const act=(p_action,p_key)=>{if(!att.checked){cstatus.textContent='Confirm the independent review first.';return;}correct({p_action,p_proposal:p.id,p_evidence:ev.value,p_key,p_attested:true},'Review decision recorded. No funds moved or ledger changed; any unresolved exception remains on hold.');};
       if(p.status==='proposed'){b.append(button('Approve review only',()=>act('approve_review',k1),'crm-primary-action'),button('Decline proposal',()=>act('decline',k2),'crm-view-action'));}else b.append(button('Withdraw review — no settlement',()=>act('withdraw',k1),'crm-view-action'));}
      cbody.append(b);}
     if(!d.proposals.length)cbody.append(node('p','No correction proposals recorded.'));
     cstatus.textContent=success||'Owner correction review loaded.';
     if(params.p_action!=='read')reconcile();
    }catch(err){if(corrections.isConnected)cstatus.textContent='Request unavailable or rejected. Check owner MFA, matched receipt, open case, review amount and evidence. No change assumed.';}
    finally{corBusy=false;for(const ctl of corrections.querySelectorAll('button,input,select'))ctl.disabled=false;}
   }
   reconcile();correct();
  }
  const invoices=box();invoices.append(node('h3','Invoice reconciliation'));
  if(!s.invoices.length)invoices.append(node('p','No practice invoices prepared.'));
  for(const i of s.invoices){const b=box();b.append(node('strong',i.invoice_number),node('p',i.vehicle),node('p','Inquiry '+i.inquiry_reference+' · '+i.quote_number),node('p',i.signature_current?(i.state==='fully_matched'?'Fully practice matched':i.state==='partial'?'Partially practice matched':'Unmatched'):'Signature review hold — do not progress'),node('p','Invoice '+usd(i.total_usd)+' · Matched '+usd(i.matched_usd)+' · Outstanding '+usd(i.outstanding_usd)),node('p','Acquisition '+usd(i.acquisition_matched_usd)+' / '+usd(i.acquisition_usd)),node('p','Inland transport '+usd(i.inland_matched_usd)+' / '+usd(i.inland_usd)),node('p','Shipping '+usd(i.shipping_matched_usd)+' / '+usd(i.shipping_usd)));invoices.append(b);}
  area.append(invoices);
  if(!historical){const reporting=box();reporting.append(node('h3','Financial reporting and receipt documents'),node('p','Confirmed synthetic bank credits only. Not a profit or revenue report.'));
   if(!financeDocs)reporting.append(node('p','Current document reporting is unavailable or the ledger changed. Refresh to reconcile.'));
   else{
    const fd=financeDocs;const months=box();months.append(node('h4','Monthly confirmed practice cash'));for(const m of fd.months)months.append(node('p',m.period+' · '+usd(m.confirmed_usd)+' · '+m.receipt_count+' receipt(s)'));if(!fd.months.length)months.append(node('p','No confirmed practice credits.'));reporting.append(months);
    const groups=box();groups.append(node('h4','Confirmed cash by milestone'));for(const m of fd.milestones)groups.append(node('p',(stage[m.stage]||m.stage)+' · '+usd(m.confirmed_usd)+' · '+m.receipt_count+' receipt(s)'));reporting.append(groups);
    const exportBtn=button('Download financial summary CSV',()=>{const rows=[['STAGING ONLY','USD','No actual funds or accounting posting'],['Category','Period or milestone','Confirmed amount','Receipt count'],...fd.months.map(x=>['Month',x.period,x.confirmed_usd,x.receipt_count]),...fd.milestones.map(x=>['Milestone',x.stage,x.confirmed_usd,x.receipt_count]),['Total','Invoice',fd.totals.invoice_usd,''],['Total','Confirmed',fd.totals.matched_usd,fd.receipt_count],['Total','Outstanding',fd.totals.outstanding_usd,''],['Exception','Pending',fd.totals.pending_usd,fd.totals.pending_count],['Exception','Rejected',fd.totals.rejected_usd,fd.totals.rejected_count]];const csv=rows.map(r=>r.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));const a=node('a');a.href=url;a.download='LAKACHE-QA-financial-summary.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);},'crm-view-action');reporting.append(exportBtn);
    const documents=box();documents.append(node('h4','Secure practice PDFs'),node('p','Receipts are generated once only after an owner-confirmed simulated bank credit. Portal availability is not email or WhatsApp delivery.'));
    for(const doc of fd.documents){const row=box();row.append(node('strong',(doc.type==='receipt'?'Receipt':'Invoice')+' · '+usd(doc.amount)),node('p',doc.number));if(doc.type==='receipt')row.append(node('p','Customer portal ready · see email delivery status below'));const btn=button('Download '+doc.type+' PDF',()=>downloadFinance(doc.number,btn),'crm-primary-action');row.append(btn);documents.append(row);}reporting.append(documents);
   }area.append(reporting);}

  if(!historical){const h=box();h.append(node('h3','Receipt delivery and accounting handoff'),node('p','Only verified, owner-matched practice receipts are eligible for consent-based email. Provider accepted does not mean delivered. WhatsApp payment receipt delivery is not enabled.'));
   if(!handoff)h.append(node('p','Handoff is unavailable. Refresh and review the ledger.'));
   else{const h0=handoff;for(const e of h0.email){const r=box();r.append(node('strong',e.receipt_number),node('p','Email: '+({accepted:'Accepted by provider — inbox delivery unverified',queued:'Queued',processing:'Processing',unknown:'Unknown — manual review required',failed:'Failed — manual review required',cancelled:'Cancelled'}[e.state]||'Unavailable')));h.append(r);}if(!h0.email.length)h.append(node('p','No receipt emails queued.'));
   h.append(node('h4','Review-only accounting journal'),node('p','Illustrative clearing and customer-funds review mapping; verify with your accountant before real postings.'),node('p','Debits '+usd(h0.debits)+' · Credits '+usd(h0.credits)+' · Matched not yet imported '+usd(h0.not_imported)));
   for(const r of h0.journal){const b=box();b.append(node('strong',r.receipt),node('p',r.date+' · '+usd(r.amount)),node('p','Debit '+r.debit_code+' · Credit '+r.credit_code));h.append(b);}
   h.append(button('Download review-only journal CSV',()=>{const rows=[['STAGING ONLY - NOT APPROVED FOR POSTING'],['Receipt','Invoice','Bank credit date','Milestone','Account code','Debit USD','Credit USD'],...h0.journal.flatMap(r=>[[r.receipt,r.invoice,r.date,r.stage,r.debit_code,r.amount,0],[r.receipt,r.invoice,r.date,r.stage,r.credit_code,0,r.amount]])];const csv=rows.map(r=>r.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));const a=node('a');a.href=url;a.download='LAKACHE-QA-review-only-journal.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);},'crm-view-action'));}
   area.append(h);}
  const exports=box();exports.append(node('h3','Accounting export'),node('p','Review-only CSVs for Lakache Auto. Separate matched receipts, invoice balances, and exceptions. Stable invoice and receipt IDs support duplicate checking; a new batch is a complete snapshot, not incremental postings. Never import multiple overlapping batches as new transactions. No QuickBooks connection or posting.'));
  if(d.batch){
   exports.append(node('strong','Practice batch '+d.batch.id),node('p','Prepared '+fmtDate(d.batch.created_at)),node('p','Fingerprint '+d.fingerprint));
   const choice=node('select');choice.setAttribute('aria-label','Accounting CSV type');
   for(const [v,l] of [['receipts','Matched cash receipts — only confirmed'],['receivables','Practice invoice balances — not issued'],['exceptions','Pending and rejected reports — not cash']]){const o=node('option',l);o.value=v;choice.append(o);}
   const preview=node('textarea');preview.readOnly=true;preview.rows=6;preview.setAttribute('aria-label','Accounting CSV preview');preview.style.width='100%';preview.style.boxSizing='border-box';preview.style.fontFamily='monospace';preview.style.fontSize='12px';preview.style.whiteSpace='pre';preview.value=accountingCsv(s,choice.value,d.batch.id);
   choice.onchange=()=>{preview.value=accountingCsv(s,choice.value,d.batch.id);};
   const download=button('Download practice CSV',()=>{const blob=new Blob(['\ufeff',accountingCsv(s,choice.value,d.batch.id)],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=node('a');a.href=url;a.download='LAKACHE-QA-'+choice.value+'-'+d.batch.id+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status.textContent='Practice CSV download requested. No external accounting posting.';},'crm-primary-action');
   exports.append(choice,preview,download);
   const intake=box();intake.append(node('h4','Rehearse accounting import'),node('p','Internal staging receipt intake only. Reuses the immutable export and skips already imported receipt IDs, including overlapping batches. No ledger posting, bank integration, or external accounting provider.'));
   const importLabel=node('label'),importCheck=node('input');importCheck.type='checkbox';importLabel.append(importCheck,document.createTextNode(' I reviewed this batch and authorize a synthetic import rehearsal only.'));
   const importButton=button('Run practice accounting import',()=>importBatch(d,historical),'crm-primary-action');importButton.disabled=true;importCheck.onchange=()=>{importButton.disabled=!importCheck.checked||!s.receipt_count;};intake.append(importLabel,importButton);exports.append(intake);
  } else if(!historical){
   const label=node('label'),attest=node('input');attest.type='checkbox';label.append(attest,document.createTextNode(' I reviewed this synthetic snapshot; matched cash only, no posting to live accounts.'));
   const prepare=button('Prepare audited practice export',()=>run('export',{p_fingerprint:d.fingerprint,p_attested:true}),'crm-primary-action');prepare.disabled=true;
   attest.onchange=()=>{prepare.disabled=!attest.checked||s.invoices.length===0;};exports.append(label,prepare);
  }
  area.append(exports);if(importState){const imports=box();imports.append(node('h3','Internal accounting intake — practice'),node('p',importState.receipt_count+' unique matched receipts · '+usd(importState.cash_usd)+' simulated total · '+importState.run_count+' audited batches'),node('p','Not actual accounts or revenue. No QuickBooks posting.'));area.append(imports);}
  if(d.history?.length){const history=box();history.append(node('h3','Recent practice export batches'));for(const b of d.history){const row=box();row.append(node('strong','Practice batch '+b.id),node('p',fmtDate(b.created_at)+' · '+b.invoice_count+' invoice(s) · '+usd(b.matched_usd)+' matched'),button('Open saved practice batch',()=>run('batch',{p_batch:b.id}),'crm-view-action'));history.append(row);}area.append(history);}
 }
 run();
}
function installWireAccounting(client){
 if(!wireAccountingEnabled()||document.getElementById('qa-finance-action'))return;
 const header=document.getElementById('workspace-secondary')||document.querySelector('.header-actions');if(!header)return;
 const action=button('Finance & accounting',()=>openWireAccounting(client),'outline app-action');action.id='qa-finance-action';header.prepend(action);
}

function installMfaSetup(client){
 installWireAccounting(client);
 if(!mfaSetupEnabled()||document.getElementById('crm-mfa-setup-action'))return;
 const header=document.getElementById('workspace-secondary')||document.querySelector('.header-actions');if(!header)return;
 const action=button('Set up MFA',()=>setupMfa(client),'outline app-action');action.id='crm-mfa-setup-action';header.prepend(action);
}
window.LakacheAcquisition={enabled,open,mfaSetupEnabled,setupMfa,installMfaSetup,quoteDraftEnabled,quoteMath,quoteMoney,prepareQuoteWorkingCopy,planQuotePayments,rehearsePaymentStages,transactionDashboardEnabled,transactionRows,transactionData,numberedQuotePreparationEnabled,reserveQuoteNumber,numberedQuoteReviewEnabled,numberedQuoteReview,numberedQuoteReviewData,customerQuotePreviewEnabled,customerQuoteVehicle,parseVehicleFeatures,featureMethod,qaHandoffDraft};
})();



