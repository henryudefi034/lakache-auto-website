/* CRM acquisition extension. Disabled until separately approved test configuration. */
(function(){
'use strict';
const config=window.LAKACHE_CRM_CONFIG||{};
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const check=r=>{if(r.error)throw Error('Request unavailable');return r.data};
const fields=[
 ['vehicle','Year, make, model and trim','text',true,200],
 ['source','Source','select',true,['IAA','Copart','Dealership','Other approved source']],
 ['listing_url','Original listing URL (internal)','url',true,2000],
 ['vin','VIN','text',false,17],['mileage','Mileage','number'],['mileage_unit','Mileage unit','select',true,['mi','km']],
 ['title_status','Title status (as reported, not verified)','text',true,200],['condition_summary','Customer-facing condition summary','textarea',true,2000],
 ['acquisition_estimate','Customer-facing acquisition estimate','money'],['service_fee','Customer-facing service fee','money'],['shipping_estimate','Customer-facing shipping estimate','money'],
 ['currency','Currency','text',true,3],['customer_note','Customer-facing notes','textarea',false,2000],
 ['private_note','Internal notes — never shared','textarea',false,4000],['confidential_cost','Confidential cost — never shared','money'],['referral_compensation','Referral compensation — never shared','money']
];
const intake=[['destination_city','Destination city','text',false,200],['referral_source','Referral source (private)','text',false,200],['requirements','Vehicle requirements: year, make/model, trim, color, mileage, seats, drivetrain, essential features','textarea',false,4000],['budget_note','Budget, currency and flexibility','textarea',false,500],['consultation','Consultation and next steps (private)','textarea',false,4000]];
function input(form,[name,label,type,required,settings],value=''){
 const l=node('label',label), n=node(type==='textarea'?'textarea':type==='select'?'select':'input');
 if(type==='select'){for(const v of settings){const o=node('option',v);o.value=v;n.append(o)}}else if(type!=='textarea'){n.type=type==='money'?'number':type;if(type==='number'||type==='money'){n.min='0';n.step=type==='money'?'0.01':'1';n.max=type==='money'?'9999999999.99':'2147483647'}}
 if(typeof settings==='number')n.maxLength=settings;
 n.name=name;n.required=!!required;n.value=value??'';l.append(n);form.append(l);return n;
}
const button=(label,fn,cls='outline')=>{const b=node('button',label,cls);b.type='button';b.onclick=fn;return b};
function collect(form,defs){const out={};const data=new FormData(form);for(const [name,,type] of defs){const v=String(data.get(name)||'').trim();out[name]=type==='number'||type==='money'?(v===''?null:Number(v)):v}return out}
async function picture(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8000000)throw Error('Choose a JPEG, PNG or WebP under 8 MB');
 const bmp=await createImageBitmap(file);try{if(!bmp.width||!bmp.height||bmp.width*bmp.height>30000000)throw Error('Image dimensions too large');const c=node('canvas'),s=Math.min(1,900/Math.max(bmp.width,bmp.height));c.width=Math.max(1,Math.round(bmp.width*s));c.height=Math.max(1,Math.round(bmp.height*s));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bmp,0,0,c.width,c.height);for(const q of [.8,.65,.45,.3]){const url=c.toDataURL('image/jpeg',q);if(url.length<=250000)return url}throw Error('Photo too large')}finally{bmp.close()}
}
function enabled(){return config.acquisitionEnabled===true&&typeof config.acquisitionOrigin==='string'&&location.origin===config.acquisitionOrigin&&location.protocol==='https:'&&typeof config.url==='string'&&config.url===config.acquisitionProjectUrl}
async function open(client,inquiry,reference){
 if(!enabled()||!inquiry?.buyer_id)return;
 const dialog=node('dialog');dialog.className='acquisition-dialog';dialog.style.width='min(1000px,96vw)';dialog.style.maxHeight='90vh';dialog.style.overflow='auto';
 document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
 const msg=node('p',''),content=node('section');msg.setAttribute('role','status');
 dialog.append(node('h2','Vehicle request · '+reference),button('Close',()=>dialog.close()),msg,content);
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
 function render(){
  content.replaceChildren();const f=node('form');f.append(node('h3','Consultation and request'));for(const field of intake)input(f,field,request?.[field[0]]);
  saveForm(f,async()=>{check(await client.from('crm_acquisition_requests').upsert({inquiry_id:inquiry.id,...collect(f,intake)},{onConflict:'inquiry_id'}));msg.textContent='Consultation saved.';await load()},'Save consultation');content.append(f);
  if(!request){content.append(node('p','Save the consultation before adding vehicles.'));return}
  content.append(node('h3','Candidate vehicles'),button('Add candidate',()=>candidateForm(null)));
  const selected=new Set();for(const c of candidates){const row=node('article',undefined,'record'),lab=node('label','Include in customer recommendation');const box=node('input');box.type='checkbox';box.style.width='auto';box.onchange=()=>box.checked?selected.add(c.id):selected.delete(c.id);lab.style.display='flex';lab.style.alignItems='center';lab.style.gap='.5rem';lab.prepend(box);row.append(node('strong',c.vehicle),node('small',[c.source,c.vin,c.title_status].filter(Boolean).join(' · ')),node('div',c.condition_summary),node('div','Mileage: '+(c.mileage===null?'Unknown':c.mileage+' '+c.mileage_unit)),node('div','Customer notes: '+(c.customer_note||'None')),node('div',['Acquisition estimate','Service fee','Shipping estimate'].map((label,i)=>label+': '+([c.acquisition_estimate,c.service_fee,c.shipping_estimate][i]===null?'Not estimated':c.currency+' '+[c.acquisition_estimate,c.service_fee,c.shipping_estimate][i])).join(' · ')),lab,button('Edit candidate',()=>candidateForm(c)));const gallery=node('div');gallery.style.display='flex';gallery.style.flexWrap='wrap';gallery.style.gap='.5rem';for(const photo of c.photos||[]){if(typeof photo==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)){const im=node('img');im.src=photo;im.alt='Approved candidate photograph';im.style.width='160px';im.style.maxWidth='100%';im.style.objectFit='contain';gallery.append(im)}}row.insertBefore(gallery,lab);content.append(row)}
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
 function candidateForm(c){
  content.replaceChildren();const f=node('form');f.append(node('h3',c?'Edit candidate':'Add candidate'));for(const field of fields)input(f,field,c?.[field[0]]??(field[0]==='currency'?'USD':field[0]==='source'?'IAA':field[0]==='mileage_unit'?'mi':''));
  const lab=node('label','Approved photos (up to 3; replaces existing photos if selected)'),file=node('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';file.multiple=true;lab.append(file);f.append(lab);const remove=node('label','Clear saved photos'),clear=node('input');clear.type='checkbox';clear.style.width='auto';remove.prepend(clear);f.append(remove);
  saveForm(f,async()=>{
   const data=collect(f,fields);let u;try{u=new URL(data.listing_url)}catch{msg.textContent='Enter an HTTPS listing URL.';return}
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
window.LakacheAcquisition={enabled,open};
})();
