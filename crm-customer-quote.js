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
 const fields='access_reference,quote_number,vehicle,vin,mileage,mileage_unit,title_status,condition_summary,photos,purchase_usd,auction_usd,service_usd,inland_usd,shipping_usd,other_usd,total_usd,access_expires_at';
 const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
 const status=t=>by('status').textContent=t;
 let client,email='',serial=0,timer=null,shown=false,saving=false,reviewStep=0;
 const terms="This is a practice agreement, not a contract.\nThe quotation is synthetic and not issued. No vehicle is reserved or purchased.\nNo money is due. A real purchase requires an issued quotation, an approved agreement and cleared required funds.\nFinal cancellation and refund terms must be provided in the real agreement before commitment.",version="qa-agreement-rehearsal-v1";
 const reviewFields={quote:'access_reference,recorded_at',agreement:'access_reference,recorded_at,document_version,document_text'};
 by('sample-terms').textContent=terms;
 function block(message,showForm=false){serial++;shown=false;resetReview();clearTimeout(timer);by('quote').hidden=true;by('access').hidden=false;by('email-form').hidden=!showForm;by('code-form').hidden=true;by('code').value='';for(const id of ['quote-title','quote-number','total','access-expiry','quote-status'])by(id).textContent='';for(const id of ['details','charges','stages','photo-stage','photos'])by(id).replaceChildren();status(message);}
 if(!cfg?.enabled||!((localPage&&localDb)||preview)||!window.supabase||!valid){block('Quotation access is not available here. Please contact your Lakache Auto representative.');return;}
 client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'lakache-quote-preview-session'}});
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 function item(parent,label,val){const row=el('div');row.append(el('dt',label),el('dd',String(val)));parent.append(row)}
 const cents=value=>{if(value===null||value===''||!/^\d+(\.\d{1,2})?$/.test(String(value)))throw Error('invalid amount');const [whole,dec='']=String(value).split('.');const n=Number(whole)*100+Number(dec.padEnd(2,'0'));if(!Number.isSafeInteger(n)||n<0)throw Error('invalid amount');return n};
 function render(q){
   if(q.access_reference!==link||!Array.isArray(q.photos)||q.photos.length>12)throw Error('invalid quote');
   const amounts=['purchase_usd','auction_usd','service_usd','inland_usd','shipping_usd','other_usd'].map(k=>cents(q[k]));
   if(amounts.reduce((a,b)=>a+b,0)!==cents(q.total_usd)||amounts[0]<=0)throw Error('invalid totals');
   const expiry=Date.parse(q.access_expires_at);if(!Number.isFinite(expiry)||expiry<=Date.now())throw Error('expired');
   by('quote-title').textContent=q.vehicle;by('quote-number').textContent=q.quote_number;
   by('total').textContent=money(cents(q.total_usd));
   by('details').replaceChildren();for(const [label,val] of [['VIN',q.vin],['Mileage',q.mileage==null?null:q.mileage+' '+(q.mileage_unit||'')],['Title status',q.title_status],['Condition',q.condition_summary]])item(by('details'),label,val||'Not recorded');
   by('charges').replaceChildren();['Vehicle purchase','Auction / seller fees','Lakache Auto service fee','Inland transportation','Ocean shipping','Other expenses'].forEach((label,i)=>item(by('charges'),label,money(amounts[i])));
   by('stages').replaceChildren();
   [['Before we buy the vehicle','Full vehicle price, seller fees and service fee',amounts[0]+amounts[1]+amounts[2]],['Before inland transportation','Transport within the United States',amounts[3]],['Before international shipping','Ocean shipping',amounts[4]],...(amounts[5]?[['Other expenses','Allocation to be confirmed',amounts[5]]]:[])].forEach(([title,description,amount],i)=>{const row=el('div');row.className='stage';const num=el('span',i+1);num.className='stage-no';const desc=el('div');desc.append(el('h3',title),el('p',description));row.append(num,desc,el('strong',money(amount)));by('stages').append(row)});
   const photos=q.photos.filter(s=>typeof s==='string'&&s.length<=250000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s));
   by('photos').replaceChildren();by('photo-stage').replaceChildren();
   function selectPhoto(i){const img=el('img');img.src=photos[i];img.alt='Vehicle photo '+(i+1);by('photo-stage').replaceChildren(img);for(const [j,b] of Array.from(by('photos').children).entries())b.setAttribute('aria-pressed',String(i===j));}
   photos.forEach((src,i)=>{const b=el('button');b.type='button';b.setAttribute('aria-label','View vehicle photo '+(i+1));const img=el('img');img.src=src;img.alt='';b.append(img,el('span','Photo '+(i+1)));b.addEventListener('click',()=>selectPhoto(i));by('photos').append(b)});
   if(photos.length)selectPhoto(0);else by('photo-stage').append(el('p','No reviewed vehicle photographs available.'));
   by('access-expiry').textContent='Test viewing access ends '+new Date(expiry).toLocaleString()+'. This is not a quotation validity date.';
   by('access').hidden=true;by('quote').hidden=false;shown=true;by('signout').hidden=false;
   clearTimeout(timer);timer=setTimeout(()=>block('Your viewing access has ended. Contact your representative.'),Math.min(expiry-Date.now(),2147483647));
 }
 function resetReview(){reviewStep=0;by('agreement-check').checked=false;by('review-quote').hidden=true;by('review-agreement').hidden=true;by('review-done').hidden=true;by('review-receipt').textContent='';by('review-status').textContent='Checking your progress…';for(const id of ['progress-quote','progress-agreement','progress-done']){by(id).removeAttribute('aria-current');by(id).classList.remove('completed')}}
 function reviewState(step,receipt){const changed=reviewStep!==step;reviewStep=step;const ids=['quote','agreement','done'];for(const [i,id] of ids.entries()){by('review-'+id).hidden=step!==i+1;const p=by('progress-'+id);p.classList.toggle('completed',step>i+1);if(step===i+1)p.setAttribute('aria-current','step');else p.removeAttribute('aria-current');}if(changed)by('agreement-check').checked=false;by('confirm-agreement').disabled=saving||!by('agreement-check').checked;by('confirm-quote').disabled=saving;by('review-status').textContent=step?'':'Review progress unavailable. Please check access again or contact your representative.';by('review-receipt').textContent=receipt?'Practice review recorded '+new Date(receipt.recorded_at).toLocaleString()+'.':'';}
 async function loadReviews(call){try{const [q,a]=await Promise.all(['quote','agreement'].map(t=>client.from('crm_qa_'+t+'_reviews').select(reviewFields[t]).eq('access_reference',link).maybeSingle()));if(call!==serial||!shown)return;if(q.error||a.error||a.data&&(!q.data||a.data.document_version!==version||a.data.document_text!==terms))throw Error('review unavailable');reviewState(a.data?3:q.data?2:1,a.data);}catch{if(call===serial&&shown)reviewState(0);}}
 async function recordReview(type){if(saving||!shown||reviewStep!==(type==='quote'?1:2)||(type==='agreement'&&!by('agreement-check').checked))return;saving=true;const call=++serial;by('confirm-quote').disabled=true;by('confirm-agreement').disabled=true;by('review-status').textContent='Saving your practice review…';try{await client.from('crm_qa_'+type+'_reviews').insert({access_reference:link});}catch{}finally{saving=false;}if(call!==serial||!shown)return;await load();if(shown&&reviewStep===(type==='quote'?1:2))by('review-status').textContent='We could not confirm that your review was saved. Please try again.';}
 by('agreement-check').addEventListener('change',()=>{by('confirm-agreement').disabled=saving||!by('agreement-check').checked});
 by('confirm-quote').addEventListener('click',()=>recordReview('quote'));
 by('confirm-agreement').addEventListener('click',()=>recordReview('agreement'));
 async function load(){
   if(saving)return;
   const call=++serial;
   try{
     const {data:user,error:authError}=await client.auth.getUser();
     if(call!==serial)return;
     if(authError||!user?.user){block('Please verify your email to continue.',true);return;}
     by('signout').hidden=false;
     const {data,error}=await client.from('crm_qa_recipient_quotes').select(fields).eq('access_reference',link).maybeSingle();
     if(call!==serial)return;
     if(error||!data){block('This quotation is not available to this email address, or viewing access has ended. Contact your representative.');return;}
     render(data);await loadReviews(call);
   }catch{if(call===serial)block('Quotation access is unavailable. Contact your representative.');}
 }
 by('email-form').hidden=false;
 by('email-form').addEventListener('submit',async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;email=by('email').value.trim();const call=++serial;
   try{await client.auth.signInWithOtp({email,options:{shouldCreateUser:false}})}catch{}finally{button.disabled=false;}
   if(call!==serial)return;
   by('email-form').hidden=true;by('code-form').hidden=false;status('If this email is registered, a verification code will arrive shortly.');by('code').focus();
 });
 by('code-form').addEventListener('submit',async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;const call=++serial;
   try{const {error}=await client.auth.verifyOtp({email,token:by('code').value.trim(),type:'email'});if(call!==serial)return;if(error){status('That code could not be verified. Please try again.');return;}by('code').value='';await load();}
   catch{if(call===serial)status('Unable to verify the code. Please try again.');}finally{button.disabled=false;}
 });
 by('change-email').addEventListener('click',()=>{serial++;email='';by('code').value='';by('code-form').hidden=true;by('email-form').hidden=false;status('');by('email').focus();});
 by('signout').addEventListener('click',async()=>{block('Signing out…');by('signout').hidden=true;email='';by('email').value='';try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;block('You have signed out. Verify your email to continue.',true);}catch{block('Sign-out could not be confirmed. Close this page before continuing.');}});
 by('recheck').addEventListener('click',load);
 window.addEventListener('hashchange',()=>{block('Checking quotation access…');location.reload()});
 window.addEventListener('pagehide',()=>{if(shown)block('Reopen your secure link and verify your email.');});
 window.addEventListener('focus',()=>{if(shown)load()});
 setInterval(()=>{if(shown)load()},30000);
})();
