'use strict';
(() => {
 const by=id=>document.getElementById(id),cfg=window.LAKACHE_CUSTOMER_QUOTE_CONFIG;
 // Only local QA or the exact dedicated preview host/project pair is eligible.
 // The checked-in configuration is disabled. Never enable this for production.
 const localPage=location.origin==='https://crm-customer.example.test'||/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin);
 const localDb=cfg?.url==='http://127.0.0.1:54321';
 const preview=cfg?.mode==='preview' && location.origin==='https://crm-preview.lakacheautos.com' && cfg?.url==='https://wxaktlpviyzwxhfqsexq.supabase.co' && /^sb_publishable_[A-Za-z0-9_-]+$/.test(cfg?.publishableKey||'');
 const link=new URLSearchParams(location.hash.slice(1)).get('quote')||'';
 const valid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(link);
 const fields='access_reference,quote_number,vehicle,vin,mileage,mileage_unit,title_status,condition_summary,photos,purchase_method,shipping_method,vehicle_features,purchase_usd,auction_usd,service_usd,inland_usd,shipping_usd,other_usd,total_usd,access_expires_at';
 const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
 const status=t=>by('status').textContent=t;
 let galleryPhotos=[],photoIndex=0,touchX=null;
 let client,contact='',channel='email',serial=0,timer=null,shown=false,saving=false,reviewStep=0;
 const legacyTerms="This is a practice agreement, not a contract.\nThe quotation is synthetic and not issued. No vehicle is reserved or purchased.\nNo money is due. A real purchase requires an issued quotation, an approved agreement and cleared required funds.\nFinal cancellation and refund terms must be provided in the real agreement before commitment.",legacyVersion="qa-agreement-rehearsal-v1";
 const termsV2="1. Parties & Scope of Service\nThis is a practice agreement, not a contract. Lakache Auto and QA Test Customer are participating in a synthetic vehicle acquisition and export rehearsal only.\n\n2. Vehicle Specification & Approved Bid Limit\nThe quotation is synthetic and not issued. No vehicle is reserved or purchased. The vehicle price and costs shown are practice figures, not authority to buy or bid.\n\n3. Payment Stages & Cleared USD Wire Policy\nNo money is due. A real purchase requires an issued quotation, an approved agreement and cleared required funds. Payment stages are illustrations only.\n\n4. Ocean Shipping & Transportation\nContainer shipping is the standard. The shipping method and amount shown are staff-prepared practice figures. Customers cannot select or change shipping here. Any real material changes must be communicated before proceeding. No shipping is booked.\n\n5. Cancellation, Failed Bid & Refund Schedule\nFinal cancellation and refund terms must be provided in the real agreement before commitment. No cancellation fee or refund is payable in this rehearsal.\n\n6. Import Eligibility & Age-Limit Compliance\nDestination vehicle eligibility and import obligations must be reviewed before a real purchase. No eligibility determination is made by this rehearsal.\n\n7. Export Title, Bill of Lading & Destination Port Charges\nNo export or shipping documents exist for this rehearsal. Destination customs, duties, clearing and port charges are excluded from the quoted practice costs.\n\n8. Governing Law, Disputes & Electronic Notice\nThe real governing law, dispute and notice provisions require approval. This rehearsal creates no legal obligations.\n\n9. Electronic Signature & Acknowledgment\nTyping QA Test Customer and confirming records a test signature and receipt for this exact practice text. It is not a real signature, binding acceptance, purchase or payment authorization.",versionV2="qa-agreement-rehearsal-v2";
 let terms=legacyTerms,version=legacyVersion;
 const reviewFields={quote:'access_reference,recorded_at',agreement:'access_reference,recorded_at,document_version,document_text',signature:'access_reference,receipt_id,signer_name,confirmed,signed_at'};
 by('sample-terms').textContent=terms;
 function block(message,showForm=false){if(preview)by("wa-choice")?.remove();serial++;shown=false;closeSupport();clearGallery();resetReview();clearTimeout(timer);by('quote').hidden=true;renderSupport(null);by('progress-nav').hidden=true;by('print-header').hidden=true;by('access').hidden=false;by('email-form').hidden=!showForm;by('code-form').hidden=true;by('code').value='';for(const id of ['quote-title','quote-number','quote-meta','total','subtotal','access-expiry','quote-status','features-note','price-note','funding-note'])by(id).textContent='';for(const id of ['details','charges','stages','photo-stage','photos','vehicle-features'])by(id).replaceChildren();status(message);}
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 // Approved representative contacts come from the verified quote, never from auth metadata.
 const localSupport=(localPage&&localDb)?(cfg?.support||{}):{}, phoneFormat=/^\+[1-9][0-9]{7,14}$/;
 function helpLink(parent,label,href,kind=''){const a=el('a',label);a.href=href;a.className='support-link '+kind;a.rel='noopener noreferrer';parent.append(a);return a;}
 let supportKey=null, supportEmail='', supportKind='', supportRequestKey=null, supportPending=null, supportEpoch=0;
 const supportMessages={
   'Email support':'Hello Lakache Auto, I need assistance with my quotation.',
   'Ask a question':'Hello Lakache Auto, I have a question about my vehicle quotation.',
   'Request video walkthrough':'Hello Lakache Auto, I would like to request a video walkthrough of my quoted vehicle.'
 };
 function closeSupport(){supportEpoch++;supportKind='';supportRequestKey=null;supportPending=null;by('support-send').hidden=true;by('support-send').disabled=false;by('support-send').textContent='Send message';by('support-submit-status').textContent='';for(const id of ['support-subject','support-message'])by(id).readOnly=false;by('support-composer').hidden=true;for(const id of ['support-recipient','support-subject','support-message'])by(id).value='';by('support-mail-app').removeAttribute('href');by('support-feedback').textContent='';}
 function fitSupportFields(){
   if(by('support-composer').hidden)return;
   for(const id of ['support-recipient','support-subject']){
     const field=by(id);
     if(!field.style)continue;
     field.style.height='auto';
     field.style.height=(field.scrollHeight+field.offsetHeight-field.clientHeight)+'px';
   }
 }
 if(typeof ResizeObserver==='function'){
   let previousWidth=-1;
   new ResizeObserver(([entry])=>{
     if(entry.contentRect.width!==previousWidth){previousWidth=entry.contentRect.width;fitSupportFields();}
   }).observe(by('support-composer'));
 }
 by('support-subject').addEventListener('keydown',event=>{if(event.key==='Enter')event.preventDefault()});
 function updateSupportDraft(){
   if(!shown||!supportEmail||by('support-composer').hidden)return;
   const subjectField=by('support-subject');
   if(/[\r\n]/.test(subjectField.value))subjectField.value=subjectField.value.replace(/[\r\n]+/g,' ');
   fitSupportFields();
   by('support-mail-app').href='mailto:'+supportEmail+'?subject='+encodeURIComponent(by('support-subject').value.replace(/[\r\n]/g,' '))+'&body='+encodeURIComponent(by('support-message').value);
 }
 function openSupport(label){
   if(!shown||!supportEmail)return;
   closeSupport();supportKind={'Email support':'email_support','Ask a question':'question','Request video walkthrough':'video_walkthrough'}[label];supportRequestKey=preview&&crypto.randomUUID?crypto.randomUUID():null;by('support-send').hidden=!supportRequestKey;
   by('support-composer').hidden=false;by('support-composer-heading').textContent=label;by('support-recipient').value=supportEmail;
   by('support-subject').value=label+' — '+by('quote-number').textContent;by('support-message').value=supportMessages[label]+'\n\nQuotation: '+by('quote-number').textContent+'\n\n';
   by('support-feedback').textContent='';updateSupportDraft();by('support-composer-heading').focus();by('support-composer').scrollIntoView({block:'nearest'});
 }
 function supportButton(target,label){const b=el('button',label);b.type='button';b.className='support-link';b.addEventListener('click',()=>openSupport(label));target.append(b);}
 async function copySupport(kind){
   if(!shown||!supportEmail||by('support-composer').hidden)return;
   const email=supportEmail;const draft=kind==='address'?email:'To: '+email+'\nSubject: '+by('support-subject').value+'\n\n'+by('support-message').value;
   try{await navigator.clipboard.writeText(draft);if(shown&&supportEmail===email&&!by('support-composer').hidden)by('support-feedback').textContent=kind==='address'?'Email address copied.':'Email draft copied. Paste it into your email application.';}
   catch{if(shown&&supportEmail===email&&!by('support-composer').hidden){by(kind==='address'?'support-recipient':'support-message').select();by('support-feedback').textContent='Clipboard unavailable. Select and copy the text manually.';}}
 }
 function renderSupport(assigned){
   const support=assigned&&typeof assigned==='object'?assigned:localSupport;
   const name=typeof support.name==='string'&&support.name.trim()===support.name&&support.name.length<=60?support.name:'';
   const phone=typeof support.phone==='string'&&phoneFormat.test(support.phone)?support.phone:'';
   const whatsapp=typeof support.whatsapp==='string'&&phoneFormat.test(support.whatsapp)?support.whatsapp:'';
   const email=typeof support.email==='string'&&support.email.length<=80&&/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(support.email)?support.email:'';
   const key=JSON.stringify([name,phone,whatsapp,email]);if(key===supportKey)return;supportKey=key;supportEmail=email;closeSupport();
   by('support-name').textContent=name?name+' · Lakache Auto':'Your Lakache Auto representative';
   by('support-avatar').textContent=name?name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase():'LA';
   by('header-phone').textContent=phone?'Call '+phone:'';
   for(const id of ['support-actions','access-support'])by(id).replaceChildren();
   const target=by('support-actions');
   if(phone){helpLink(target,'Call '+phone,'tel:'+phone);helpLink(target,'Text support','sms:'+phone);}if(whatsapp)helpLink(target,'WhatsApp chat','https://wa.me/'+whatsapp.slice(1),'whatsapp');if(email)supportButton(target,'Email support');
   if(localPage&&localDb&&email)helpLink(by('access-support'),'Email support','mailto:'+email);
   by('support-unavailable').hidden=!!(phone||whatsapp||email);
   const print=by('support-print');print.hidden=!(name&&(phone||whatsapp||email));print.textContent=print.hidden?'':['Representative: '+name,phone?'Phone: '+phone:'',whatsapp?'WhatsApp: '+whatsapp:'',email?'Email: '+email:''].filter(Boolean).join(' · ');
   for(const label of ['Ask a question','Request video walkthrough']){
     if(email){supportButton(target,label);continue;}
     const message=supportMessages[label],href=whatsapp?'https://wa.me/'+whatsapp.slice(1)+'?text='+encodeURIComponent(message):phone?'sms:'+phone+'?body='+encodeURIComponent(message):'';
     if(href)helpLink(target,label,href);
   }
 }
 async function submitSupport(){
   if(!preview||!shown||!supportEmail||!supportRequestKey||by('support-composer').hidden||by('support-send').disabled)return;
   const subject=by('support-subject').value.trim(),message=by('support-message').value.trim();
   if(!subject||!message||subject.length>160||message.length>2000){by('support-submit-status').textContent='Enter a subject and message before sending.';return;}
   const epoch=supportEpoch;
   if(!supportPending)supportPending={p_reference:link,p_key:supportRequestKey,p_kind:supportKind,p_subject:subject,p_message:message};
   by('support-send').disabled=true;by('support-submit-status').textContent='Recording your request…';
   for(const id of ['support-subject','support-message'])by(id).readOnly=true;
   try{
     const {data,error}=await client.rpc('crm_qa_submit_support',supportPending);
     if(epoch!==supportEpoch||!shown)return;
     if(error||data?.status!=='recorded'||!(/^[a-f0-9-]{36}$/i.test(data?.id||'')))throw Error('not confirmed');
     by('support-submit-status').textContent='Message received. Your request reference: '+data.id+'. Your representative will follow up.';by('support-send').textContent='Message recorded';supportRequestKey=null;
   }catch{
     if(epoch!==supportEpoch||!shown)return;
     by('support-submit-status').textContent='We could not confirm submission. Retry the same message or use the email options below.';by('support-send').disabled=false;by('support-send').textContent='Retry message';
   }
 }
 by('support-send').addEventListener('click',submitSupport);
 by('support-close').addEventListener('click',()=>{closeSupport();by('assistance').focus();});
 by('support-copy-address').addEventListener('click',()=>copySupport('address'));
 by('support-copy-message').addEventListener('click',()=>copySupport('message'));
 for(const id of ['support-subject','support-message'])by(id).addEventListener('input',updateSupportDraft);
 renderSupport(null);
 function helpFocus(){const section=shown?by('assistance'):by('access-help');section.scrollIntoView({block:'start'});section.focus({preventScroll:true});}
 by('help-header').addEventListener('click',helpFocus);
 by('walkthrough-gallery').addEventListener('click',()=>{helpFocus();if(shown&&supportEmail)openSupport('Request video walkthrough');});
 // Printing is an authenticated action; no public PDF endpoint is created.
 function printQuote(){if(shown&&!by('quote').hidden){by('quote').classList.remove('package-print');window.print();}}
 function printPackage(){if(!shown||by('quote').hidden||reviewStep!==4||by('review-done').hidden)return;by('quote').classList.add('package-print');try{window.print();}catch(e){by('quote').classList.remove('package-print');throw e;}}
 by('print-header').addEventListener('click',printQuote);by('print-bottom').addEventListener('click',printQuote);by('print-package').addEventListener('click',printPackage);
 let expanded=[];window.addEventListener('beforeprint',()=>{expanded=shown?[...by('vehicle-features').querySelectorAll('details:not([open])')]:[];expanded.forEach(x=>x.open=true);});window.addEventListener('afterprint',()=>{expanded.forEach(x=>x.open=false);expanded=[];by('quote').classList.remove('package-print');});
 function setChannel(next){channel=next;const sms=next==='sms';by('email-fields').hidden=sms;by('email').disabled=sms;by('email').required=!sms;by('phone-fields').hidden=!sms;by('phone').disabled=!sms;by('phone').required=sms;by('sms-status').textContent=sms&&!cfg.smsEnabled?'Text-message verification is not available yet. Please choose email for now.':'';by('email-form').querySelector('button[type=submit]').disabled=sms&&!cfg.smsEnabled;}
 for(const input of by('email-form').querySelectorAll('input[name=channel]'))input.addEventListener('change',()=>setChannel(input.value));
 function item(parent,label,val){const row=el('div');row.append(el('dt',label),el('dd',String(val)));parent.append(row)}
 const cents=value=>{if(value===null||value===''||!/^\d+(\.\d{1,2})?$/.test(String(value)))throw Error('invalid amount');const [whole,dec='']=String(value).split('.');const n=Number(whole)*100+Number(dec.padEnd(2,'0'));if(!Number.isSafeInteger(n)||n<0)throw Error('invalid amount');return n};
 function clearGallery(){const viewer=by('photo-viewer');if(viewer.open)viewer.close();by('viewer-image').removeAttribute('src');galleryPhotos=[];photoIndex=0;by('photo-stage').disabled=true;by('photos').replaceChildren();by('photo-stage').replaceChildren();}
 function zoom(on){by('viewer-image-wrap').classList.toggle('zoomed',on);by('zoom-photo').setAttribute('aria-pressed',String(on));by('zoom-photo').textContent=on?'Zoom out':'Zoom in';by('viewer-image-wrap').scrollTo(0,0);}
 function selectPhoto(i){if(!galleryPhotos.length)return;photoIndex=(i+galleryPhotos.length)%galleryPhotos.length;const img=el('img');img.src=galleryPhotos[photoIndex];img.alt='Vehicle photo '+(photoIndex+1);const overlay=el('span','⤢ Enlarge · '+(photoIndex+1)+' / '+galleryPhotos.length);overlay.className='photo-overlay';by('photo-stage').replaceChildren(img,overlay);for(const [j,b] of Array.from(by('photos').children).entries())b.setAttribute('aria-pressed',String(photoIndex===j));if(by('photo-viewer').open){zoom(false);by('viewer-image').src=galleryPhotos[photoIndex];by('viewer-image').alt=img.alt;by('photo-counter').textContent=(photoIndex+1)+' of '+galleryPhotos.length;by('prev-photo').disabled=by('next-photo').disabled=galleryPhotos.length<2;}}
 function openPhoto(i){if(!shown||!galleryPhotos.length)return;by('photo-viewer').showModal();selectPhoto(i);by('close-viewer').focus();}
 by('photo-stage').addEventListener('click',()=>openPhoto(photoIndex));
 by('close-viewer').addEventListener('click',()=>by('photo-viewer').close());
 by('photo-viewer').addEventListener('close',()=>{by('viewer-image').removeAttribute('src');zoom(false);});
 by('prev-photo').addEventListener('click',()=>selectPhoto(photoIndex-1));by('next-photo').addEventListener('click',()=>selectPhoto(photoIndex+1));
 by('zoom-photo').addEventListener('click',()=>zoom(by('zoom-photo').getAttribute('aria-pressed')!=='true'));
 by('photo-viewer').addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();selectPhoto(photoIndex+(e.key==='ArrowLeft'?-1:1));}});
 by('viewer-image-wrap').addEventListener('touchstart',e=>{touchX=e.touches.length===1&&!by('viewer-image-wrap').classList.contains('zoomed')?e.touches[0].clientX:null;},{passive:true});
 by('viewer-image-wrap').addEventListener('touchend',e=>{if(touchX!==null&&e.changedTouches.length===1){const dx=e.changedTouches[0].clientX-touchX;if(Math.abs(dx)>55)selectPhoto(photoIndex+(dx<0?1:-1));}touchX=null;},{passive:true});
 function renderFeatures(q){const target=by('vehicle-features');const items=Array.isArray(q.vehicle_features)?q.vehicle_features.slice(0,24).filter(f=>f&&typeof f.label==='string'&&f.label.trim()&&f.label.length<=100&&typeof f.detail==='string'&&f.detail.length<=400):[];const signature=JSON.stringify(items);if(target.dataset.signature!==signature||!target.childElementCount){target.replaceChildren();target.dataset.signature=signature;for(const f of items){if(f.detail.trim()){const d=el('details');d.append(el('summary',f.label),el('p',f.detail));target.append(d);}else{const row=el('div',f.label);row.className='feature-label';target.append(row);}}}by('features-note').textContent=items.length?'Reviewed equipment for this vehicle. Select a feature to learn more.':'No vehicle-specific features have been reviewed yet. Ask your representative for a confirmed equipment list.';}
 function render(q){
   if(q.access_reference!==link||!Array.isArray(q.photos)||q.photos.length>12)throw Error('invalid quote');
   const amounts=['purchase_usd','auction_usd','service_usd','inland_usd','shipping_usd','other_usd'].map(k=>cents(q[k]));
   if(amounts.reduce((a,b)=>a+b,0)!==cents(q.total_usd)||amounts[0]<=0)throw Error('invalid totals');
   const expiry=Date.parse(q.access_expires_at);if(!Number.isFinite(expiry)||expiry<=Date.now())throw Error('expired');
   version=['shared_container','dedicated_container','roro','custom'].includes(q.shipping_method)?versionV2:legacyVersion;terms=version===versionV2?termsV2:legacyTerms;by('sample-terms').textContent=terms;
   by('quote-title').textContent=q.vehicle;by('quote-number').textContent=q.quote_number;
   by('total').textContent=money(cents(q.total_usd));by('agreement-reference').textContent=q.quote_number+' · '+version;by('agreement-vehicle').textContent=q.vehicle;by('agreement-total').textContent=money(cents(q.total_usd))+' USD';by('agreement-first').textContent=money(amounts[0]+amounts[1]+amounts[2])+' USD';by('agreement-shipping-amount').textContent=money(amounts[4]);by('agreement-inland').textContent=money(amounts[3]);by('agreement-ocean').textContent=money(amounts[4]);by('agreement-other').textContent=money(amounts[5]);by('agreement-other-row').hidden=!amounts[5];by('subtotal').textContent=by('total').textContent+' USD';by('quote-meta').textContent=[q.mileage==null?'':Number(q.mileage).toLocaleString('en-US')+' '+(q.mileage_unit||''),q.title_status].filter(Boolean).join(' · ');
   by('details').replaceChildren();for(const [label,val] of [['VIN',q.vin],['Mileage',q.mileage==null?null:q.mileage+' '+(q.mileage_unit||'')],['Title status',q.title_status],['Condition',q.condition_summary]])item(by('details'),label,val||'Not recorded');
   const shipping={shared_container:['Shared container','The vehicle is transported in a shared shipping container.'],dedicated_container:['Dedicated container','The vehicle is transported in a dedicated shipping container.'],roro:['RoRo shipping','Your representative has arranged roll-on / roll-off transport.'],custom:['Custom shipping arrangement','Your representative will confirm the agreed transportation details.']};
   const chosen=Object.prototype.hasOwnProperty.call(shipping,q.shipping_method)?shipping[q.shipping_method]:['Container shipping is our standard','Shipping method for this older quotation has not been recorded; your representative will confirm the arrangement.'];
   by('agreement-shipping-method').textContent=chosen[0];by('agreement-shipping-description').textContent=chosen[1];
   const method=q.purchase_method==='auction_bid'?'auction_bid':q.purchase_method==='buy_now'?'buy_now':'unknown';
   const auction=method==='auction_bid',direct=method==='buy_now';
   by('price-label').textContent=direct?'Total to Lakache Auto':'Estimated total to Lakache Auto';
   by('price-note').textContent=auction?'Based on the approved maximum bid and estimated fees; the final winning price may differ.':direct?'Subject to confirmed availability and approved quotation.':'Purchase method and final price will be confirmed before commitment.';
   by('agreement-price-note').textContent=by('price-note').textContent;
   by('funding-note').textContent='The full vehicle purchase price (or approved maximum bid), applicable seller or auction fees and Lakache service fee must be received and cleared before we buy or place any bid. This lets us pay promptly if we win. We will not exceed your approved bid limit without updated approval and sufficient cleared funds. Any unused funds or cancellation will be handled under the approved agreement.';
   renderFeatures(q);
   by('charges').replaceChildren();[auction?'Maximum vehicle bid':'Vehicle purchase','Auction / seller fees','Lakache Auto service fee','Inland transportation','Ocean shipping','Other expenses'].forEach((label,i)=>item(by('charges'),label,money(amounts[i])));
   by('stages').replaceChildren();
   [[direct?'Before we buy the vehicle':auction?'Before we place a bid':'Before we buy or place a bid',auction?'Approved maximum bid, estimated auction fees and service fee':'Full vehicle price or approved bid limit, fees and service fee',amounts[0]+amounts[1]+amounts[2]],['Before inland transportation','Transport within the United States',amounts[3]],['Before international shipping','Ocean shipping',amounts[4]],...(amounts[5]?[['Other expenses','Allocation to be confirmed',amounts[5]]]:[])].forEach(([title,description,amount],i)=>{const row=el('div');row.className='stage';const num=el('span',i+1);num.className='stage-no';const desc=el('div');desc.append(el('h3',title),el('p',description));row.append(num,desc,el('strong',money(amount)));by('stages').append(row)});
   const photos=q.photos.filter(s=>typeof s==='string'&&s.length<=250000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s));
   if(JSON.stringify(photos)!==JSON.stringify(galleryPhotos)||!by('photo-stage').childElementCount){
     if(by('photo-viewer').open)by('photo-viewer').close();galleryPhotos=photos;photoIndex=0;by('photos').replaceChildren();by('photo-stage').replaceChildren();by('photo-stage').disabled=!photos.length;
     photos.forEach((src,i)=>{const b=el('button');b.type='button';b.setAttribute('aria-label','View vehicle photo '+(i+1));const img=el('img');img.src=src;img.alt='';b.append(img,el('span','Photo '+(i+1)));b.addEventListener('click',()=>openPhoto(i));by('photos').append(b)});
     if(photos.length)selectPhoto(0);else by('photo-stage').append(el('span','No reviewed vehicle photographs available.'));
   }
   by('access-expiry').textContent='Test viewing access ends '+new Date(expiry).toLocaleString()+'. This is not a quotation validity date.';
   by('access').hidden=true;by('quote').hidden=false;shown=true;by('signout').hidden=false;by('progress-nav').hidden=false;by('print-header').hidden=false;
   clearTimeout(timer);timer=setTimeout(()=>block('Your viewing access has ended. Contact your representative.'),Math.min(expiry-Date.now(),2147483647));
 }
 function waPreference(view){
   if(!preview || !shown || view!==serial)return;
   const root=el('div');root.id='wa-choice';
   const heading=el('h2','WhatsApp updates (optional)');
   const help=el('p','Email works without WhatsApp. You can withdraw here or reply STOP. Messages already sent cannot be recalled.');
   const label=el('label');label.className='review-check';
   const check=el('input');check.type='checkbox';
   const description=el('span');
   label.append(check,description);
   const save=el('button','Save preference');save.type='button';save.className='secondary';
   const status=el('p');status.setAttribute('role','status');
   root.append(heading,label,help,save,status);
   by('wa-choice')?.remove();
   by('assistance').insertBefore(root,by('assistance').firstElementChild);
   let prior=false,busy=false,failed=false;
   function sync(){
     check.disabled=busy||failed;
     save.disabled=busy||(!failed&&check.checked===prior);
     save.textContent=failed?'Check preference again':prior&&!check.checked?'Withdraw consent':'Save preference';
   }
   async function update(action){
     if(busy||!shown||view!==serial)return;
     busy=true;sync();status.textContent=action==='status'?'Checking preference…':'Saving…';
     try{
       const {data,error}=await client.rpc('crm_qa_wa_preference',{p_reference:link,p_action:action,p_version:'wa-qa-v1'});
       if(!shown||view!==serial||!root.isConnected)return;
       if(error)throw error;
       if(data===null){root.remove();return;}
       if(typeof data.enabled!=='boolean'||!/^\d{4}$/.test(data.last4))throw Error();
       failed=false;prior=check.checked=data.enabled;
       description.textContent='Send me WhatsApp messages from Lakache Auto when I sign practice agreements. Test number ending in '+data.last4+'.';
       status.textContent=(action==='status'?'':'Saved. ')+(prior?'WhatsApp is on for future practice signatures.':'WhatsApp is off.');
     }catch{
       failed=true;status.textContent='Could not confirm your preference. Check again or contact sales@lakacheautos.com to opt out.';
     }finally{busy=false;sync();}
   }
   check.addEventListener('change',()=>{sync();status.textContent=check.checked===prior?(prior?'WhatsApp is on.':'WhatsApp is off.'):'Unsaved change. Use the button below the checkbox to confirm.';});
   save.addEventListener('click',()=>update(failed?'status':check.checked?'grant':'withdraw'));
   update('status');
 }
 function signatureReady(){return by('signature-name').value.trim()==='QA Test Customer'&&by('signature-check').checked;}
 // On wide screens the agreement uses two independently stacked columns.
 // Preserve the original document order for mobile, quotation reference and printing.
 const wideAgreement=window.matchMedia('screen and (min-width:801px)');
 let printingAgreement=false;
 function syncAgreementLayout(){
   const flow=by('review-flow'),sidebar=by('agreement-sidebar'),document=by('agreement-document'),summary=by('agreement-summary-card'),terms=by('agreement-terms-card'),assistance=by('assistance');
   const wide=!printingAgreement&&wideAgreement.matches&&by('quote').classList.contains('agreement-mode');
   if(wide){
     if(summary.parentElement!==sidebar)sidebar.prepend(summary);
     if(assistance.parentElement!==sidebar)sidebar.append(assistance);
   }else{
     if(summary.parentElement!==document)document.insertBefore(summary,terms);
     if(assistance.parentElement===sidebar)flow.after(assistance);
   }
 }
 wideAgreement.addEventListener('change',syncAgreementLayout);
 window.addEventListener('beforeprint',()=>{printingAgreement=true;syncAgreementLayout();});
 window.addEventListener('afterprint',()=>{printingAgreement=false;syncAgreementLayout();});
 function setReviewView(reference=false){const agreement=reviewStep>=2;by('quote').classList.toggle('agreement-mode',agreement&&!reference);by('quote').classList.toggle('quote-reference-mode',agreement&&reference);by('agreement-document').hidden=!agreement;by('back-quote').hidden=!agreement||reference;by('return-agreement').hidden=!agreement||!reference;by('print-bottom').textContent=agreement&&!reference?(reviewStep===4?'Print / Save signed practice agreement PDF':'Print / Save sample agreement PDF'):'Print / Save full quotation PDF';syncAgreementLayout();}
 function resetReview(){clearWire();by('quote').classList.remove('package-print');reviewStep=0;by('review-title').textContent='Your next step';by('quote-check').checked=false;by('agreement-check').checked=false;by('signature-check').checked=false;by('signature-name').value='';for(const id of ['review-quote','review-agreement','review-signature','review-done'])by(id).hidden=true;by('review-receipt').textContent='';by('signature-receipt').replaceChildren();for(const id of ['agreement-reference','agreement-vehicle','agreement-total','agreement-first','agreement-inland','agreement-ocean','agreement-other','agreement-shipping-amount','agreement-shipping-method','agreement-shipping-description','agreement-price-note'])by(id).textContent='';by('review-status').textContent='Checking your progress…';setReviewView();for(const id of ['progress-quote','progress-agreement','progress-done']){by(id).removeAttribute('aria-current');by(id).classList.remove('completed');by(id).querySelector('.step-dot').textContent=String(['progress-quote','progress-agreement','progress-done'].indexOf(id)+1);by(id).removeAttribute('aria-label')}}
 function reviewState(step,receipt){const changed=reviewStep!==step;if(step!==4||!receipt)by('quote').classList.remove('package-print');reviewStep=step;by('review-title').textContent=step===4?'You’re finished':'Your next step';for(const [id,i] of [['quote',1],['agreement',2],['signature',3],['done',4]])by('review-'+id).hidden=step!==i;for(const [i,id] of ['quote','agreement','done'].entries()){const p=by('progress-'+id);const completed=step>i+1;p.classList.toggle('completed',completed);p.querySelector('.step-dot').textContent=completed?'✓':String(i+1);if(completed)p.setAttribute('aria-label',p.lastElementChild.textContent+' — complete');else p.removeAttribute('aria-label');if(Math.min(step,3)===i+1&&step!==4)p.setAttribute('aria-current','step');else p.removeAttribute('aria-current');}if(changed){by('agreement-check').checked=false;by('quote-check').checked=false;by('signature-check').checked=false;by('signature-name').value='';setReviewView();}by('confirm-agreement').disabled=saving||!by('agreement-check').checked;by('confirm-quote').disabled=saving||!by('quote-check').checked;by('confirm-signature').disabled=saving||!signatureReady();by('review-status').textContent=step?'':'Review progress unavailable. Please check access again or contact your representative.';by('signature-receipt').replaceChildren();if(receipt){for(const [label,value] of [['Receipt reference',receipt.receipt_id],['Practice signer',receipt.signer_name],['Recorded on',new Date(receipt.signed_at).toLocaleString()],['Agreement version',version]])item(by('signature-receipt'),label,value);}}
 async function loadReviews(call){try{const [q,a,s]=await Promise.all(['quote','agreement','signature'].map(t=>client.from(t==='signature'?'crm_qa_agreement_signatures':'crm_qa_'+t+'_reviews').select(reviewFields[t]).eq('access_reference',link).maybeSingle()));if(call!==serial||!shown)return;if(q.error||a.error||s.error||a.data&&(!q.data||a.data.document_version!==version||a.data.document_text!==terms)||s.data&&(!a.data||s.data.signer_name!=='QA Test Customer'||s.data.confirmed!==true||!Number.isFinite(Date.parse(s.data.signed_at))||!s.data.receipt_id))throw Error('review unavailable');reviewState(s.data?4:a.data?3:q.data?2:1,s.data);if(s.data)await loadWire(call);else clearWire();}catch{if(call===serial&&shown){reviewState(0);clearWire();}}}
 async function recordReview(type){const expected={quote:1,agreement:2,signature:3}[type];if(saving||!shown||reviewStep!==expected||(type==='signature'&&!signatureReady())||(type==='agreement'&&!by('agreement-check').checked)||(type==='quote'&&!by('quote-check').checked))return;saving=true;const call=++serial;for(const id of ['confirm-quote','confirm-agreement','confirm-signature'])by(id).disabled=true;by('review-status').textContent='Saving your practice '+(type==='signature'?'signature':'review')+'…';try{await client.from(type==='signature'?'crm_qa_agreement_signatures':'crm_qa_'+type+'_reviews').insert(type==='signature'?{access_reference:link,signer_name:'QA Test Customer',confirmed:true}:type==='agreement'&&version===versionV2?{access_reference:link,document_version:version}:{access_reference:link});}catch{}finally{saving=false;}if(call!==serial||!shown)return;await load();if(shown&&reviewStep===expected)by('review-status').textContent='We could not confirm that your progress was saved. Please try again.';else if(shown&&reviewStep>expected)by('review-flow').scrollIntoView({block:'start'});}
 by('quote-check').addEventListener('change',()=>{by('confirm-quote').disabled=saving||!by('quote-check').checked});
 by('agreement-check').addEventListener('change',()=>{by('confirm-agreement').disabled=saving||!by('agreement-check').checked});
 for(const id of ['signature-name','signature-check']) by(id).addEventListener('input',()=>{by('confirm-signature').disabled=saving||!signatureReady()});
 by('confirm-quote').addEventListener('click',()=>recordReview('quote'));
 by('confirm-agreement').addEventListener('click',()=>recordReview('agreement'));
 by('confirm-signature').addEventListener('click',()=>recordReview('signature'));
 by('back-quote').addEventListener('click',()=>{setReviewView(true);by('quote-title').scrollIntoView({block:'start'});});
 by('return-agreement').addEventListener('click',()=>{setReviewView();by('review-flow').scrollIntoView({block:'start'});});
 async function load(){
   if(saving||wireBusy)return;
   const call=++serial;
   try{
     const {data:user,error:authError}=await client.auth.getUser();
     if(call!==serial)return;
     if(authError||!user?.user){block('Please verify your email or mobile number to continue.',true);return;}
     by('signout').hidden=false;
     const {data,error}=await client.from('crm_qa_recipient_quotes').select(fields).eq('access_reference',link).maybeSingle();
     if(call!==serial)return;
     if(error||!data){block(channel==='sms'?'This quotation is not available to this mobile number, or viewing access has ended. Contact your representative.':'This quotation is not available to this email address, or viewing access has ended. Contact your representative.');return;}
     if(!shown)renderSupport(null);render(data);waPreference(call);if(typeof client.rpc==='function'){try{const rep=await client.rpc('crm_qa_customer_representative',{p_reference:link});if(call!==serial||!shown)return;renderSupport(rep.error?null:rep.data);}catch{if(call!==serial||!shown)return;renderSupport(null);}}await loadReviews(call);
   }catch{if(call===serial)block('Quotation access is unavailable. Contact your representative.');}
 }

 const wireLabels={acquisition:'Vehicle acquisition and service',inland_transport:'Inland transportation',export_shipping:'International shipping'};
 let wireState=null,wireBusy=false;
 const wireMoney=n=>money(Math.round(Number(n)*100));
 const wireToday=()=>new Date().toISOString().slice(0,10);
 function clearWire(){
   wireState=null;if(!by('customer-wire-portal'))return;by('customer-wire-portal').hidden=true;by('wire-content').hidden=true;by('wire-status').textContent='';
   by('wire-invoice').replaceChildren();by('wire-stages').replaceChildren();by('wire-reports').replaceChildren();by('wire-stage').replaceChildren();by('wire-report-form').reset();
 }
 async function downloadWireDoc(number,control){
   if(!preview||!shown||reviewStep!==4||wireBusy)return;
   const call=serial;control.disabled=true;by('wire-status').textContent='Preparing your secure practice PDF…';
   try{const r=await client.rpc('crm_qa_customer_wire_document',{p_reference:link,p_document:number});
    if(call!==serial||!shown||reviewStep!==4)return;
    const v=r.data;if(r.error||v?.practice!==true||v.authorization!==false||v.number!==number||!/^[A-Z0-9-]+\.pdf$/.test(v.filename))throw Error();
    const bytes=Uint8Array.from(atob(v.base64.replace(/\s/g,'')),x=>x.charCodeAt(0));const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');if(digest!==v.sha256)throw Error();if(call!==serial||!shown||reviewStep!==4)return;const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));const a=document.createElement('a');a.href=url;a.download=v.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    by('wire-status').textContent='Practice PDF download requested. This does not confirm a real payment.';
   }catch{if(call===serial&&shown)by('wire-status').textContent='Practice PDF unavailable. Refresh payment status and try again.';}finally{control.disabled=false;}
 }
 async function renderWireEmail(d,container){
   const id=serial;let panel=container.querySelector('[data-wire-email]');if(panel)panel.remove();
   panel=el('article');panel.className='wire-record';panel.setAttribute('data-wire-email','true');
   const h=el('strong','Practice receipt email');const msg=el('p','Checking delivery preferences…');msg.setAttribute('role','status');panel.append(h,msg);container.prepend(panel);
   const statuses={queued:'Queued',processing:'Processing',accepted:'Accepted by email provider — check your inbox',failed:'Failed — contact support',unknown:'Unknown — contact support',cancelled:'Cancelled'};
   async function run(action='read',number=null){if(id!==serial||!shown||reviewStep!==4||!panel.isConnected)return;for(const b of panel.querySelectorAll('button'))b.disabled=true;
     try{const r=await client.rpc('crm_qa_wire_receipt_email_customer',{p_reference:link,p_action:action,p_receipt:number});if(id!==serial||!shown||!panel.isConnected)return;if(r.error||r.data?.practice!==true||r.data.authorization!==false)throw Error();
       panel.replaceChildren(h,msg);if(!r.data.eligible){msg.textContent='Email delivery is not available for this practice quotation. Download verified PDFs below.';return;}
       msg.textContent='Email is optional and limited to your verified controlled test inbox. No real payment is confirmed. '+(r.data.future_email?'Automatic email for future matched practice receipts is enabled.':'Automatic email for future receipts is off.');
       const b=el('button',r.data.future_email?'Turn off future receipt emails':'Enable future practice receipt emails');b.type='button';b.className='secondary';b.onclick=()=>run(r.data.future_email?'disable':'enable');panel.append(b);
       for(const receipt of d.reports.filter(x=>x.decision==='matched'&&x.receipt_number)){const st=r.data.receipts.find(x=>x.receipt_number===receipt.receipt_number);panel.append(el('p',wireMoney(receipt.bank_amount)+' practice receipt — '+(st?statuses[st.state]||'Unavailable':'Not emailed')));if(!st){const send=el('button','Email this '+wireMoney(receipt.bank_amount)+' practice receipt');send.type='button';send.className='secondary';send.onclick=()=>run('request',receipt.receipt_number);panel.append(send);}}
     }catch{if(id===serial&&panel.isConnected){panel.replaceChildren(h,msg);msg.textContent='Receipt email status unavailable. Refresh practice payment status before retrying.';}}
   }await run();
 }
 function renderWire(d){
   if(!d||d.practice!==true||d.authorization!==false)throw Error('payment portal unavailable');
   by('customer-wire-portal').hidden=false;wireState=d;
   if(!d.invoice){by('wire-content').hidden=true;by('wire-status').textContent='A practice invoice has not been prepared. No payment is due.';return;}
   by('wire-content').hidden=false;const inv=d.invoice,summary=by('wire-invoice');summary.replaceChildren();
   for(const [label,val] of [['Practice invoice',inv.number],['Quotation',inv.quote_number],['Vehicle',inv.vehicle],['Vehicle cost',wireMoney(inv.purchase)],['Seller fees',wireMoney(inv.seller)],['Service fee',wireMoney(inv.service)],['Inland transport',wireMoney(inv.inland)],['Shipping',wireMoney(inv.shipping)],['Total practice invoice',wireMoney(inv.total)],['Independently matched',wireMoney(inv.matched)],['Outstanding practice balance',wireMoney(inv.outstanding)]])item(summary,label,val);
   const invoiceDownload=by('wire-invoice-download');invoiceDownload.onclick=()=>downloadWireDoc(inv.number,invoiceDownload);
   const milestone=by('wire-stages'),select=by('wire-stage'),prev=select.value;milestone.replaceChildren();select.replaceChildren();
   for(const s of d.stages){const card=el('article');card.className='wire-record';card.append(el('strong',wireLabels[s.stage]),el('p','Expected '+wireMoney(s.expected)+' · Matched '+wireMoney(s.matched)),el('p','Outstanding '+wireMoney(s.remaining)+' · Awaiting review '+wireMoney(s.pending)));milestone.append(card);
     if(Number(s.reportable)>0){const opt=el('option',wireLabels[s.stage]);opt.value=s.stage;select.append(opt);}}
   if([...select.options].some(o=>o.value===prev))select.value=prev;
   by('wire-report-form').hidden=d.held||!select.options.length;
   const reports=by('wire-reports');reports.replaceChildren();
   for(const r of d.reports){const row=el('article');row.className='wire-record';row.append(el('strong',wireLabels[r.stage]+' — '+wireMoney(r.amount)),el('p',r.reference+' · '+r.date));const badge=el('strong',r.decision==='matched'?'Practice payment matched by owner':r.decision==='rejected'?'Not confirmed — contact your representative':'Report received — awaiting bank confirmation');badge.className='wire-badge '+r.decision;row.append(badge);
      if(r.decision==='matched'&&r.receipt_number){row.append(el('p','Practice receipt: '+r.receipt_number),el('p','Matched '+wireMoney(r.bank_amount)+' · '+r.bank_date));const download=el('button','Download practice receipt PDF');download.type='button';download.className='secondary';download.addEventListener('click',()=>downloadWireDoc(r.receipt_number,download));row.append(download);}
      reports.append(row);}
   if(!d.reports.length)reports.append(el('p','No transfer reports yet.'));
   if(!d.reconciliation_hold)void renderWireEmail(d,reports);else reports.prepend(el('p','Receipt email requests are paused during reconciliation review. Existing practice PDFs remain available.'));
   if(d.held)by('wire-status').textContent=d.reconciliation_hold?'Payment reconciliation is under review. New transfer reports are paused. Contact your representative; no payment is due.':'Payment reporting is on hold. Contact your representative. No payment is due.';
   else if(d.acknowledged_reference)by('wire-status').textContent='Report recorded: '+d.acknowledged_reference+'. Check its current status below. This is not payment confirmation.';
   else by('wire-status').textContent='Practice payment status loaded. No actual money is due.';
 }
 async function loadWire(call){
   if(!by('customer-wire-portal')||!preview||!shown||reviewStep!==4||wireBusy)return;
   by('customer-wire-portal').hidden=false;
   if(!wireState)by('wire-status').textContent='Checking your practice invoice…';
   try{const r=await client.rpc('crm_qa_customer_wire_portal',{p_reference:link});if(call!==serial||!shown||reviewStep!==4)return;if(r.error)throw Error('unavailable');renderWire(r.data);}
   catch{if(call===serial&&shown){clearWire();by('customer-wire-portal').hidden=false;by('wire-status').textContent='Payment reporting is not available for this quotation. No payment is due.';}}
 }
 by('wire-refresh')?.addEventListener('click',()=>load());
 by('wire-sample')?.addEventListener('click',()=>{
   if(!wireState||wireBusy)return;const s=wireState.stages.find(x=>x.stage===by('wire-stage').value);if(!s||Number(s.reportable)<=0)return;
   by('wire-amount').value=Math.min(500,Number(s.reportable)).toFixed(2);by('wire-reference').value='QA-WIRE-PORTAL-'+crypto.randomUUID().slice(0,8).toUpperCase();by('wire-date').value=wireToday();by('wire-attest').checked=false;
   by('wire-status').textContent='Synthetic sample loaded. Review and acknowledge before reporting.';
 });
 by('wire-report-form')?.addEventListener('submit',async e=>{
   e.preventDefault();if(!preview||!shown||reviewStep!==4||wireBusy||!wireState||wireState.held||!by('wire-attest').checked)return;
   const stage=by('wire-stage').value,amount=Number(by('wire-amount').value),reference=by('wire-reference').value.trim().toUpperCase(),date=by('wire-date').value;
   const s=wireState.stages.find(x=>x.stage===stage);if(!s||!Number.isFinite(amount)||amount<=0||amount>Number(s.reportable)||!/^QA-WIRE-[A-Z0-9-]{4,40}$/.test(reference)||!date){by('wire-status').textContent='Check the synthetic amount, date and reference. If unsure, contact support.';return;}
   wireBusy=true;const call=++serial;const controls=[...e.target.querySelectorAll('input,select,button')];controls.forEach(x=>x.disabled=true);by('wire-status').textContent='Recording your practice report…';
   try{const r=await client.rpc('crm_qa_customer_wire_portal',{p_reference:link,p_action:'report',p_stage:stage,p_amount:amount,p_transfer_ref:reference,p_date:date,p_attest:true});if(call!==serial||!shown||reviewStep!==4)return;if(r.error)throw Error('report');renderWire(r.data);by('wire-report-form').reset();}
   catch{if(call===serial&&shown)by('wire-status').textContent='Report could not be confirmed as saved. Refresh payment status before retrying the same reference. No payment is confirmed.';}
   finally{wireBusy=false;controls.forEach(x=>x.disabled=false);}
 });

 if(!cfg?.enabled||!((localPage&&localDb)||preview)||!window.supabase||!valid){block('Quotation access is not available here. Please contact your Lakache Auto representative.');return;}
 client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'lakache-quote-preview-session'}});
 by('email-form').hidden=false;
 setChannel('email');
 by('email-form').addEventListener('submit',async e=>{e.preventDefault();const button=e.target.querySelector('button');if(channel==='sms'&&!cfg.smsEnabled)return;const sms=channel==='sms';contact=sms?by('phone').value.trim().replace(/[\s().-]/g,''):by('email').value.trim();
   if(sms&&!phoneFormat.test(contact)){status('Enter an international mobile number including the country code, such as +234 or +1.');return;}
   button.disabled=true;for(const input of e.target.querySelectorAll('input[name=channel]'))input.disabled=true;const call=++serial;
   try{await client.auth.signInWithOtp({... (sms?{phone:contact,options:{channel:'sms',shouldCreateUser:false}}:{email:contact,options:{shouldCreateUser:false}})})}catch{}finally{button.disabled=false;for(const input of e.target.querySelectorAll('input[name=channel]'))input.disabled=false;}
   if(call!==serial)return;
   by('email-form').hidden=true;by('code-form').hidden=false;by('code-label').textContent=sms?'Your text message verification code':'Your email verification code';status('If this '+(sms?'mobile number':'email')+' is registered, a verification code will arrive shortly.');by('code').focus();
 });
 by('code-form').addEventListener('submit',async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;const call=++serial;
   try{const {error}=await client.auth.verifyOtp({... (channel==='sms'?{phone:contact,type:'sms'}:{email:contact,type:'email'}),token:by('code').value.trim()});if(call!==serial)return;if(error){status('That code could not be verified. Please try again.');return;}by('code').value='';await load();}
   catch{if(call===serial)status('Unable to verify the code. Please try again.');}finally{button.disabled=false;}
 });
 by('change-email').addEventListener('click',()=>{serial++;contact='';by('code').value='';by('code-form').hidden=true;by('email-form').hidden=false;status('');by(channel==='sms'?'phone':'email').focus();});
 by('signout').addEventListener('click',async()=>{block('Signing out…');by('signout').hidden=true;contact='';by('email').value='';by('phone').value='';try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;block('You have signed out. Verify your email or mobile number to continue.',true);}catch{block('Sign-out could not be confirmed. Close this page before continuing.');}});
 by('recheck').addEventListener('click',load);
 window.addEventListener('hashchange',()=>{block('Checking quotation access…');location.reload()});
 window.addEventListener('pagehide',()=>{if(shown)block('Reopen your secure link and verify your email or mobile number.');});
 window.addEventListener('focus',()=>{if(shown)load()});
 setInterval(()=>{if(shown)load()},30000);
})();



