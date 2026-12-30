(async function(){
'use strict';
const $=id=>document.getElementById(id), config=window.LAKACHE_CRM_CONFIG||{};
const show=(id,on)=>{$(id).hidden=!on}, notice=s=>{$('message').textContent=s};
if(!config.url||!config.publishableKey){show('setup',true);return}
if(!window.supabase){notice('Supabase library failed to load. Refresh the page.');return}
const client=window.supabase.createClient(config.url,config.publishableKey,{auth:{autoRefreshToken:true,persistSession:true}});
show('setup',false);
let inquiries=[],buyers=[],staff=[],currentUserId=null,admin=false,editing=null,view='all',recovering=false,pipelineStatus='all',followupView='all',ownerView='all';
const recoveryRedirect=new URL('crm.html',window.location.href).origin+new URL('crm.html',window.location.href).pathname;
function recoveryMode(){recovering=true;show('auth',false);show('app',false);show('logout',false);show('recovery',true);notice('Enter and confirm your new password.');}
client.auth.onAuthStateChange((event)=>{if(event==='PASSWORD_RECOVERY')recoveryMode()});
if(window.location.hash.includes('type=recovery'))recoveryMode();
const fields={
 buyer:[['full_name','Full name','text',true],['email','Email','email'],['phone','Phone','tel'],['company','Company','text'],['buyer_type','Buyer type','select',false,['Licensed vehicle dealer','Licensed automotive exporter / trade business','Other business','Individual buyer','Exploring / not sure']],['destination_country','Destination country','text'],['verification_status','Verification status','select',false,['unverified','pending','verified','rejected']],['notes','Internal notes','textarea']],
 inquiry:[['buyer_id','Buyer','buyer'],['vehicle_interest','Vehicle interest','text'],['message','Inquiry details','textarea'],['status','Status','select',false,['new','contacted','qualifying','negotiating','follow_up','won','lost','closed']],['follow_up_at','Follow-up date','date'],['assigned_to','Assigned staff','staff']]
};
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
function addField(container,definition,value){const [name,title,type,required,opts]=definition,label=el('label',title);let input;
if(type==='select'||type==='buyer'||type==='staff'){input=document.createElement('select');const options=type==='buyer'?[['','No linked buyer'],...buyers.map(b=>[b.id,b.full_name])]:type==='staff'?[['','Unassigned'],...staff.map(s=>[s.user_id,s.display_name|| (s.user_id===currentUserId?'My administrator account':`Administrator ${s.user_id.slice(0,8)}`)])]:opts.map(o=>[o,statusName(o)]);options.forEach(([v,t])=>{const o=el('option',t);o.value=v;input.append(o)})}
else if(type==='textarea')input=document.createElement('textarea');
else{input=document.createElement('input');input.type=type==='date'?'date':type}
input.name=name;input.required=!!required;input.value=value==null?'':type==='date'?String(value).slice(0,10):String(value);label.append(input);container.append(label)}
const statusNames={new:'New',contacted:'Contacted',qualifying:'Qualifying',quoted:'Quoted',negotiating:'Negotiating',follow_up:'Follow-up',won:'Won',lost:'Lost',closed:'Closed',unverified:'Unverified',pending:'Pending',verified:'Verified',rejected:'Rejected'};
function statusName(v){return statusNames[v]||v||'Not provided'}
function reference(i){const stored=i.reference||i.inquiry_reference||i.reference_number;if(stored)return stored;const d=new Date(i.created_at||'');return i.id&&!Number.isNaN(d.getTime())?`LA-${d.getUTCFullYear()}-${String(i.id).slice(0,8).toUpperCase()}`:''}
function referenceCopy(i){const btn=el('button','Copy reference','outline');btn.type='button';btn.onclick=async()=>{try{await navigator.clipboard.writeText(reference(i));btn.textContent='Copied';notice('Inquiry reference copied.')}catch{notice('Unable to copy automatically. Select and copy the displayed reference.')}};return btn}
function ownerName(id){const approved=staff.find(s=>s.user_id===id)?.display_name;if(approved)return approved;return (id===currentUserId?'My administrator account':staff.find(s=>s.user_id===id)?`Administrator ${id.slice(0,8)}`:null)||(id?'Assigned administrator':'Unassigned')}
function buyerSummary(id){const section=$('buyer-summary');section.replaceChildren();const b=buyers.find(x=>x.id===id);section.hidden=!b;if(!b)return;section.append(el('h3','Linked buyer qualification'));const details=[['Name',b.full_name],['Email',b.email],['Phone',b.phone],['Company',b.company],['Buyer type',b.buyer_type],['Destination',b.destination_country],['Verification',statusName(b.verification_status)],['Internal notes',b.notes]];for(const [label,value] of details){const row=el('div',undefined,'summary-row');row.append(el('small',label),el('span',value||'Not provided'));section.append(row)}const edit=el('button','Edit buyer profile','outline');edit.type='button';edit.onclick=()=>{const target=buyers.find(x=>x.id===id);$('editor').close();if(target)editor('buyer',target)};if(!rep())section.append(edit)}
function mountStaffMail(record){
 $('preview-mail')?.remove();
 if(!record||!admin||record.assigned_to!==currentUserId||location.hostname!=='crm-preview.lakacheautos.com'||new URL(config.url).hostname!=='wxaktlpviyzwxhfqsexq.supabase.co')return;
 const box=document.createElement('details');box.id='preview-mail';
 box.innerHTML='<summary style="cursor:pointer;font-weight:700;padding:14px 0">Compose email</summary><div style="background:#f6f8fa;color:#172334;border:1px solid #cbd5df;border-radius:12px;padding:16px;display:grid;gap:12px"><strong>Staging · Test delivery only</strong><span>To: henryudefi@gmail.com (locked)</span><small>From: notifications@lakacheautos.com · Replies: sales@lakacheautos.com</small><span id="mail-ref"></span><label>Subject<input id="mail-sub" maxlength="120" placeholder="What is this email about?"></label><label>Message<textarea id="mail-text" rows="6" maxlength="3000" style="min-height:150px" placeholder="Use synthetic test information only."></textarea></label><small>Plain text · 3,000 characters maximum. The inquiry reference and staging label are added automatically.</small><div style="display:flex;gap:10px;flex-wrap:wrap"><button type="button" id="mail-review">Review email</button><button type="button" class="outline" id="mail-edit" hidden>Edit message</button><button type="button" id="mail-send" hidden>Send test email</button></div><div role="status" aria-live="polite" id="mail-state"></div></div>';
 $('activity-section').before(box);
 const sub=$('mail-sub'),body=$('mail-text'),review=$('mail-review'),edit=$('mail-edit'),send=$('mail-send'),state=$('mail-state');
 $('mail-ref').textContent='Inquiry '+reference(record);
 let busy=false,request=crypto.randomUUID();
 const ready=on=>{sub.readOnly=body.readOnly=on;review.hidden=on;edit.hidden=send.hidden=!on};
 ready(false);
 for(const input of [sub,body])input.onkeydown=e=>{if(e.key==='Enter'&&input===sub)e.preventDefault()};
 review.onclick=()=>{if(!sub.value.trim()||!body.value.trim()){state.textContent='Enter both a subject and a message.';return}ready(true);state.textContent='Review the text above. Only the Gmail test inbox will receive this message.'};
 edit.onclick=()=>{if(!busy){ready(false);state.textContent=''}};
 send.onclick=async()=>{
  if(busy||!sub.readOnly||editing?.record?.id!==record.id)return;
  busy=send.disabled=edit.disabled=true;state.textContent='Checking permission and sending…';
  try{
   const {data,error}=await client.rpc('crm_preview_send_mail',{p_id:request,p_inquiry:record.id,p_subject:sub.value.trim(),p_body:body.value.trim()});
   if(error){state.textContent='Request not confirmed. Check history, MFA and assignment before retrying.';return}
   let phase=data;
   for(let i=0;i<15&&['queued','sending'].includes(phase);i++){
    await new Promise(r=>setTimeout(r,1000));
    const check=await client.rpc('crm_preview_mail_status',{p_id:request});
    if(check.error)break;phase=check.data;
   }
   if(phase==='accepted'){
    state.textContent='Email accepted by the provider. Check the test inbox for delivery.';
    if(box.isConnected&&editing?.record?.id===record.id)await loadActivities(record.id);
    request=crypto.randomUUID();sub.value=body.value='';ready(false);
   }else state.textContent=phase==='failed'?'Provider rejected this request. Contact an administrator.':'Delivery unconfirmed. Check activity history before sending again.';
  }catch{state.textContent='Connection interrupted. Check activity history before retrying.'}
  finally{busy=send.disabled=edit.disabled=false}
 };
}
async function editor(type,record,initialBuyer=null){if(rep()&&(type!=='inquiry'||!canEditInquiry(record)))return;editing={type,record};buyerSummary(type==='inquiry'?(record?.buyer_id||initialBuyer):null);$('editor-title').textContent=(record?'Edit ':'New ')+(type==='buyer'?'buyer':'inquiry');$('record-fields').replaceChildren();if(type==='inquiry'&&record&&reference(record)){const label=el('label','Inquiry reference');const input=document.createElement('input');input.type='text';input.readOnly=true;input.value=reference(record);label.append(input);$('record-fields').append(label,referenceCopy(record))}if(type==='inquiry'&&record?.buyer_id&&window.LakacheAcquisition?.enabled()){const acq=el('button','Vehicle request & recommendations','crm-primary-action');acq.type='button';acq.onclick=()=>{$('editor').close();window.LakacheAcquisition.open(client,record,reference(record));};$('record-fields').append(acq)}fields[type].filter(f=>!rep()||['status','follow_up_at'].includes(f[0])).map(f=>rep()&&f[0]==='status'?[...f.slice(0,4),f[4].filter(x=>!['won','lost','closed'].includes(x))]:f).forEach(f=>addField($('record-fields'),f,record?.[f[0]]??(f[0]==='buyer_id'?initialBuyer:f[0]==='status'&&type==='inquiry'?'new':undefined)));if(type==='inquiry'){$('record-fields').querySelector('[name="buyer_id"]')?.addEventListener('change',e=>buyerSummary(e.target.value))}mountStaffMail(type==='inquiry'?record:null);$('activity-section').hidden=type!=='inquiry'||!record;$('activity-note').value='';$('activity-type').value='General note';$('editor').showModal();if(type==='inquiry'&&record)await loadActivities(record.id)}
async function loadActivities(id){const {data,error}=await client.from('crm_activities').select('id,note,created_at').eq('inquiry_id',id).order('created_at',{ascending:false}).limit(100);$('activity-list').replaceChildren();if(error){$('activity-list').append(el('p','Unable to load notes: '+error.message));return}for(const a of data){const item=el('div',undefined,'record');const match=String(a.note||'').match(/^\[(Call|Email|WhatsApp|Meeting|Document review|Next step)\] ([\s\S]*)$/);if(match){item.append(el('span',match[1],'activity-type'),el('small',new Date(a.created_at).toLocaleString()),el('div',match[2]))}else{item.append(el('small',new Date(a.created_at).toLocaleString()),el('div',a.note))}$('activity-list').append(item)}if(!data.length)$('activity-list').append(el('p','No activity notes yet.'))}
$('add-activity').onclick=async()=>{if(!admin||editing?.type!=='inquiry'||!editing.record)return;const note=$('activity-note').value.trim();if(!note)return;const category=$('activity-type').value;const savedNote=category==='General note'?note:'['+category+'] '+note;const {error}=await client.from('crm_activities').insert({inquiry_id:editing.record.id,note:savedNote});if(error){notice('Unable to save activity: '+error.message);return}$('activity-note').value='';await loadActivities(editing.record.id);if($('app').dataset.workspace==='buyer-profile')await renderBuyerProfile();notice('Internal activity note saved.')};
$('cancel').onclick=()=>$('editor').close();$('add-buyer').onclick=()=>editor('buyer',null);$('add-inquiry').onclick=()=>editor('inquiry',null);
$('record-form').onsubmit=async e=>{e.preventDefault();if(!admin)return;const {type,record}=editing;const payload=Object.fromEntries(new FormData(e.target).entries());for(const key of Object.keys(payload))if(payload[key]==='')payload[key]=null;if(type==='buyer'&&!payload.full_name){notice('Buyer name is required.');return}if(type==='inquiry'){if(!rep())payload.source=record?.source||'manual';else if((payload.follow_up_at||'')===(record.follow_up_at||'').slice(0,10))delete payload.follow_up_at;if(payload.follow_up_at)payload.follow_up_at=new Date(payload.follow_up_at+'T12:00:00').toISOString()}
const table=type==='buyer'?'crm_buyers':'crm_inquiries';let query=record?client.from(table).update(payload).eq('id',record.id):client.from(table).insert(payload);if(previewScope&&record)query=query.select('id');const {error,data}=await query;if(!error&&previewScope&&record&&data?.[0]?.id!==record.id)return resetStaff();if(error){notice('Save failed: '+error.message);return}$('editor').close();notice('Record saved.');await load()};
function isOpen(i){return !['won','lost','closed'].includes(i.status)}
function followupKind(i){if(!i.follow_up_at||!isOpen(i))return 'none';const d=new Date(i.follow_up_at);if(Number.isNaN(d.getTime()))return 'none';const today=new Date();today.setHours(0,0,0,0);const next=new Date(today);next.setDate(next.getDate()+1);const due=new Date(d);due.setHours(0,0,0,0);return due<today?'overdue':due<next?'today':'upcoming'}
function isDue(i){return ['overdue','today'].includes(followupKind(i))}
function followupLabel(i){const kind=followupKind(i);return kind==='overdue'?'Overdue':kind==='today'?'Due today':kind==='upcoming'?'Upcoming':''}
function matchesView(i){const b=buyers.find(x=>x.id===i.buyer_id);return view==='all'||view==='new'&&i.status==='new'||view==='due'&&isDue(i)||view==='unverified'&&b&&b.verification_status!=='verified'}
let staffRole=null;
const rep=()=>staffRole==='sales_rep';
const canEditInquiry=i=>!rep()||!!(i&&i.assigned_to===currentUserId&&['new','contacted','qualifying','negotiating','follow_up'].includes(i.status));
let scopeVersion=0, checking=false, locked=false, baseline=null;
function scopeKey(list,people){
 return JSON.stringify([list.map(i=>[i.id,i.buyer_id,i.assigned_to]).sort(),people.map(b=>b.id).sort()]);
}
function maskStaff(){document.documentElement.style.opacity='0';document.documentElement.inert=true}
function resetStaff(){
 if(locked)return;
 locked=true;scopeVersion++;maskStaff();
 location.reload();
}
const previewScope=location.origin==='https://crm-preview.lakacheautos.com';
async function endStaffSession(){
 if(locked)return;
 locked=true;admin=false;dashboardLoaded=false;scopeVersion++;maskStaff();
 inquiries=[];buyers=[];staff=[];currentUserId=null;
 const timeout=setTimeout(()=>location.reload(),8000);
 try{await client.auth.signOut({scope:'local'})}
 finally{clearTimeout(timeout);location.reload()}
}
async function staffCheck(){
 const {data,error}=await client.rpc('crm_qa_staff_check');
 if(error||typeof data?.enabled!=='boolean')throw Error('Cannot verify staff session');
 return data;
}
async function verifyScope(download=false){
 if(!admin||!dashboardLoaded||locked||document.hidden)return;
 if(checking){if(download)notice('Access check in progress. Please retry.');return}
 checking=true;
 const version=scopeVersion,uid=currentUserId;
 const deadline=setTimeout(resetStaff,6000);
 try{
  if(previewScope){
   const access=await staffCheck();
   if(!access.enabled)return endStaffSession();
   if((access.staff_role??null)!==staffRole)return resetStaff();
   if(locked||document.hidden)return;
   if(uid!==access.uid||version!==scopeVersion||
      JSON.stringify([access.items.sort(),access.buyers.sort()])!==baseline)return resetStaff();
   if(!download){
    document.documentElement.style.opacity='';document.documentElement.inert=false;
    return;
   }
  }
  const [auth,b,i]=await Promise.all([
   client.auth.getUser(),
   client.from('crm_buyers').select(download?'*':'id').order('created_at',{ascending:false}).limit(500),
   client.from('crm_inquiries').select(download?'*':'id,buyer_id,assigned_to').order('created_at',{ascending:false}).limit(500)
  ]);
  if(locked||document.hidden)return;
  if(auth.error||auth.data?.user?.id!==uid||uid!==currentUserId||!admin||b.error||i.error||
     !Array.isArray(b.data)||!Array.isArray(i.data)||version!==scopeVersion||
     scopeKey(i.data,b.data)!==baseline)return resetStaff();
  document.documentElement.style.opacity='';document.documentElement.inert=false;
  if(download)saveFollowups(i.data,b.data);
 }catch{resetStaff()}
 finally{clearTimeout(deadline);checking=false}
}
function exportFollowups(){return verifyScope(true)}
document.addEventListener('visibilitychange',()=>{
 if(!admin)return;
 if(document.hidden){scopeVersion++;maskStaff()}
 else if(!dashboardLoaded||checking)resetStaff();
 else verifyScope();
});
window.addEventListener('pageshow',e=>{if(e.persisted&&admin)resetStaff()});
window.addEventListener('pagehide',()=>{if(admin)maskStaff()});
client.auth.onAuthStateChange((event,session)=>{
 if(admin&&(event==='SIGNED_OUT'||(session?.user?.id&&session.user.id!==currentUserId)))resetStaff();
});
setInterval(()=>verifyScope(),previewScope?5000:30000);
window.addEventListener('focus',()=>{if(previewScope)verifyScope()});
window.addEventListener('offline',()=>{if(admin&&previewScope)maskStaff()});
window.addEventListener('online',()=>{if(admin&&previewScope)resetStaff()});
function saveFollowups(inquiries,buyers){const rows=inquiries.filter(i=>isOpen(i)&&i.follow_up_at).map(i=>{const b=buyers.find(x=>x.id===i.buyer_id);return [i.id,reference(i),i.vehicle_interest||'',statusName(i.status),followupLabel(i),new Date(i.follow_up_at).toLocaleDateString(),b?.full_name||'',b?.email||'',b?.phone||'',statusName(b?.verification_status),ownerName(i.assigned_to)]});const escapeCsv=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const csv=[['Inquiry ID','Reference','Vehicle','Stage','Follow-up category','Follow-up date','Buyer','Email','Phone','Buyer verification','Assigned staff'],...rows].map(row=>row.map(escapeCsv).join(',')).join('\r\n');const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='lakache-followups-'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notice('Exported '+rows.length+' follow-up records. Keep this file private.')}

let selectedBuyer=null,profileRequest=0,profileTab='overview';
function setProfileTab(tab){profileTab=tab;const root=$('buyer-profile');root.dataset.tab=tab;root.querySelectorAll('[data-profile-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.profileTab===tab)))}
function profileContact(label,href){const a=el('a',label,'profile-contact');if(href){a.href=href;if(href.startsWith('https:')){a.target='_blank';a.rel='noopener noreferrer'}}else{a.setAttribute('aria-disabled','true');a.title='Contact information not available'}return a}

function buyerLink(b){const button=el('button',b.full_name,'buyer-link');button.type='button';const arrow=el('span','›','buyer-link-arrow');arrow.setAttribute('aria-hidden','true');button.append(arrow);button.onclick=()=>openBuyer(b.id);return button}
function openBuyer(id){if(!admin||!$('buyer-profile'))return;selectedBuyer=id;profileTab='overview';$('buyer-directory').click();$('app').dataset.workspace='buyer-profile';renderBuyerProfile();window.scrollTo(0,0)}
async function renderBuyerProfile(){const token=++profileRequest;if(!admin||$('app').dataset.workspace!=='buyer-profile')return;const b=buyers.find(x=>x.id===selectedBuyer);if(!b){$('buyer-directory').click();return}document.querySelector('header h1').firstChild.textContent='Buyer profile';document.querySelector('header p').textContent='Buyer details and linked inquiry history';$('buyer-profile-name').textContent=b.full_name;$('buyer-profile-edit').onclick=()=>editor('buyer',b);const details=$('buyer-profile-details');details.replaceChildren();for(const [label,value] of [['Company',b.company],['Email',b.email],['Phone',b.phone],['Country',b.destination_country],['Buyer type',b.buyer_type],['Verification',statusName(b.verification_status)],['Internal notes',b.notes]]){const item=el('div');item.append(el('small',label),el('div',value||'Not provided'));details.append(item)}const linked=inquiries.filter(i=>i.buyer_id===b.id);const profileStages=buckets(linked,'status',stagePalette);bar($('profile-stage-bar'),profileStages);legend($('profile-stage-legend'),profileStages.filter(x=>x.count),'No associated inquiries');if($('buyer-profile-actions')){setProfileTab(profileTab);$('buyer-profile-avatar').textContent=String(b.full_name||'Buyer').trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();$('buyer-profile-subtitle').textContent=[b.destination_country,b.buyer_type].filter(Boolean).join(' · ');const verification=$('buyer-profile-verification');verification.textContent=statusName(b.verification_status);verification.className='verification-chip'+(b.verification_status==='verified'?' verified':'');const raw=String(b.phone||'').trim(),digits=raw.replace(/[^0-9]/g,'');const international=(raw.startsWith('+')||raw.startsWith('00'))?digits.replace(/^00/,''):b.destination_country==='United States'&&digits.length===10?'1'+digits:b.destination_country==='United States'&&digits.length===11&&digits.startsWith('1')?digits:'';const actions=$('buyer-profile-actions');actions.replaceChildren(profileContact('Email',b.email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)?'mailto:'+encodeURIComponent(b.email):null),profileContact('Call',digits.length>=7&&digits.length<=15?'tel:'+(international?'+'+international:digits):null),profileContact('WhatsApp',international.length>=8&&international.length<=15?'https://wa.me/'+international:null));$('buyer-profile-new').onclick=()=>editor('inquiry',null,b.id);$('buyer-profile-total').textContent=linked.length;$('buyer-profile-active').textContent=linked.filter(isOpen).length;$('buyer-profile-due').textContent=linked.filter(isDue).length;}const list=$('buyer-profile-inquiries');list.replaceChildren();for(const i of linked){const row=el('div',undefined,'record');row.append(el('strong',i.vehicle_interest||'General inquiry'),el('small',reference(i)+' · '+statusName(i.status)));const edit=el('button','Edit inquiry','outline');edit.onclick=()=>editor('inquiry',i);if(canEditInquiry(i))row.append(edit);if(i.buyer_id&&window.LakacheAcquisition?.enabled()){const action=el('button','Recommendations','crm-primary-action');action.onclick=()=>window.LakacheAcquisition.open(client,i,reference(i));row.append(action)}list.append(row)}if(!linked.length)list.append(el('p','No linked inquiries.'));const history=$('buyer-profile-history');history.replaceChildren(el('p',linked.length?'Loading activity…':'No linked inquiry activity.'));if(!linked.length)return;const {data,error}=await client.from('crm_activities').select('id,inquiry_id,note,created_at').in('inquiry_id',linked.map(i=>i.id)).order('created_at',{ascending:false}).limit(100);if(token!==profileRequest||!admin||$('app').dataset.workspace!=='buyer-profile')return;history.replaceChildren();if(error){history.append(el('p','Unable to load activity.'));return}for(const a of data){const row=el('div',undefined,'record');row.append(el('small',new Date(a.created_at).toLocaleString()+' · '+(linked.find(i=>i.id===a.inquiry_id)?.vehicle_interest||'Inquiry')),el('div',a.note));const match=String(a.note||'').match(/^\[(Call|Email|WhatsApp|Meeting|Document review|Next step)\] ([\s\S]*)$/);if(match){row.lastChild.textContent=match[2];row.insertBefore(el('span',match[1],'activity-type'),row.lastChild)}history.append(row)}if(!data.length)history.append(el('p','No activity notes yet.'))}
document.querySelectorAll('[data-profile-tab]').forEach(b=>b.addEventListener('click',()=>setProfileTab(b.dataset.profileTab)));
$('buyer-profile-back')?.addEventListener('click',()=>$('buyer-directory').click());


let dashboardLoaded=false;
const stagePalette=[['new','New','#b91c1c'],['contacted','Contacted','#3468b2'],['qualifying','Qualifying','#8a5bb4'],['quoted','Quoted','#c47a14'],['negotiating','Negotiating','#b85c1e'],['follow_up','Follow-up','#167e91'],['won','Won','#278564'],['lost','Lost','#8c535a'],['closed','Closed','#677487'],['unknown','Other','#9aa5b1']];
const verificationPalette=[['verified','Verified','#278564'],['pending','Pending','#c47a14'],['unverified','Unverified','#b91c1c'],['rejected','Rejected','#677487'],['unknown','Not recorded','#9aa5b1']];
function buckets(rows,key,palette){
 const counts=new Map(palette.map(([id])=>[id,0]));
 for(const row of rows){const value=counts.has(row[key])?row[key]:'unknown';counts.set(value,(counts.get(value)||0)+1)}
 return palette.map(([id,label,color])=>({id,label,color,count:counts.get(id)||0}));
}
function bar(root,items){root.replaceChildren();const total=items.reduce((n,x)=>n+x.count,0);for(const item of items){if(!item.count)continue;const segment=el('span');segment.style.flexGrow=String(item.count);segment.style.flexBasis='0';segment.style.backgroundColor=item.color;segment.title=item.label+': '+item.count;root.append(segment)}return total}
function dot(color){const n=el('span',undefined,'chart-dot');n.style.backgroundColor=color;n.setAttribute('aria-hidden','true');return n}
function legend(root,items,empty){root.replaceChildren();const total=items.reduce((n,x)=>n+x.count,0);if(!total){root.append(el('small',empty));return}for(const item of items){const row=el('div',undefined,'legend-item');row.append(dot(item.color),el('span',item.label),el('strong',String(item.count)));root.append(row)}}
function activity(root,rows,label){root.replaceChildren();if(rows.length&&rows.some(row=>!row.created_at||!Number.isFinite(Date.parse(row.created_at)))){root.append(el('small','Date history unavailable'));return}
 const days=[];const today=new Date();today.setHours(0,0,0,0);
 for(let i=6;i>=0;i--){const start=new Date(today);start.setDate(start.getDate()-i);const end=new Date(start);end.setDate(end.getDate()+1);days.push({label:start.toLocaleDateString(undefined,{month:'short',day:'numeric'}),count:rows.filter(row=>{const date=new Date(row.created_at);return date>=start&&date<end}).length})}
 const count=days.reduce((n,d)=>n+d.count,0),max=Math.max(1,...days.map(d=>d.count));const graph=el('div',undefined,'mini-bars');graph.setAttribute('role','img');graph.setAttribute('aria-label',days.map(d=>d.label+': '+d.count).join(', '));for(const day of days){const item=el('span');item.style.height=(day.count?Math.max(8,day.count/max*100):0)+'%';item.style.opacity=day.count?'1':'.18';item.title=day.label+': '+day.count;graph.append(item)}root.append(graph,el('small',count+' '+label+' in last 7 days'))
}
function ratio(root,part,total,label,color){root.replaceChildren();const track=el('div',undefined,'metric-bar');track.setAttribute('aria-hidden','true');bar(track,[{count:part,color,label},{count:Math.max(0,total-part),color:'#e5e9ee',label:'Other'}]);root.append(track,el('small',total?part+' of '+total+' '+label:'No inquiries yet'))}
function dashboardMetrics(){
 const stages=buckets(inquiries,'status',stagePalette);const stageRoot=$('stage-legend');stageRoot.replaceChildren();bar($('stage-bar'),stages);$('stage-total').textContent=inquiries.length+' loaded';
 if(!inquiries.length)stageRoot.append(el('small','No inquiries yet.'));else for(const stage of stages.filter(x=>x.count)){const button=el('button');button.type='button';button.append(dot(stage.color),el('span',stage.label+' '+stage.count));button.setAttribute('aria-label','Filter by stage: '+stage.label+' ('+stage.count+')');button.onclick=()=>{if(stage.id==='unknown')return;$('pipeline-status').value=stage.id;pipelineStatus=stage.id;view='all';ownerView='all';followupView='all';$('owner-filter').value='all';$('followup-filter').value='all';$('filter').value='';$('pipeline-status').dispatchEvent(new Event('change'))};if(stage.id==='unknown'){button.disabled=true;button.title='Other stages are included in totals'}stageRoot.append(button)}
 const followups=[{label:'Overdue',count:inquiries.filter(i=>followupKind(i)==='overdue').length,color:'#b91c1c'},{label:'Due today',count:inquiries.filter(i=>followupKind(i)==='today').length,color:'#c47a14'},{label:'Upcoming',count:inquiries.filter(i=>followupKind(i)==='upcoming').length,color:'#3468b2'}];const total=followups.reduce((n,x)=>n+x.count,0);const donut=$('followup-donut');donut.replaceChildren(el('strong',String(total)));let offset=0;const stops=[];for(const item of followups){if(!item.count)continue;let next=offset+item.count/total*100;stops.push(item.color+' '+offset+'% '+next+'%');offset=next}donut.style.background=total?'conic-gradient('+stops.join(',')+')':'#e5e9ee';legend($('followup-legend'),followups,'No scheduled follow-ups');
 const verification=buckets(buyers,'verification_status',verificationPalette);bar($('verification-bar'),verification);legend($('verification-legend'),verification,'No buyer profiles yet');
 activity($('inquiry-activity'),inquiries,'created');activity($('buyer-activity'),buyers,'registered');ratio($('new-share'),inquiries.filter(i=>i.status==='new').length,inquiries.length,'inquiries are new','#3468b2');ratio($('due-share'),inquiries.filter(isDue).length,inquiries.length,'inquiries need follow-up','#c47a14');
 const counts=[inquiries.length,inquiries.filter(i=>i.assigned_to===currentUserId).length,inquiries.length,buyers.length,inquiries.filter(i=>buyers.some(b=>b.id===i.buyer_id&&b.verification_status!=='verified')).length,inquiries.filter(isDue).length];
 document.querySelectorAll('.sidebar .nav-link').forEach((button,i)=>{let count=button.querySelector('.nav-count');if(!count){count=el('span',undefined,'nav-count');count.setAttribute('aria-hidden','true');button.append(count)}count.textContent=String(counts[i]||0)});
 $('stage-overview').hidden=!dashboardLoaded||!['dashboard',undefined].includes($('app').dataset.workspace);
}
$('workspace-search').onsubmit=e=>{e.preventDefault();const term=$('workspace-search-input').value;const workspace=$('app').dataset.workspace;if(workspace==='buyers'){$('buyer-filter').value=term;render();$('buyer-filter').focus()}else{if(workspace==='buyer-profile')$('dashboard-nav').click();$('filter').value=term;render();$('filter').focus()}};
new MutationObserver(()=>{$('stage-overview').hidden=$('app').hidden||!dashboardLoaded||!['dashboard',undefined].includes($('app').dataset.workspace)}).observe($('app'),{attributes:true,attributeFilter:['data-workspace','hidden']});

function render(){dashboardMetrics();const q=$('filter').value.trim().toLowerCase(),buyerQuery=$('buyer-filter').value.trim().toLowerCase();$('overdue-count').textContent=inquiries.filter(i=>followupKind(i)==='overdue').length;$('today-count').textContent=inquiries.filter(i=>followupKind(i)==='today').length;$('upcoming-count').textContent=inquiries.filter(i=>followupKind(i)==='upcoming').length;$('total').textContent=inquiries.length;$('new').textContent=inquiries.filter(i=>i.status==='new').length;$('followups').textContent=inquiries.filter(isDue).length;$('buyers-count').textContent=buyers.length;for(const [id,value] of [['buyer-total',buyers.length],['buyer-verified',buyers.filter(b=>b.verification_status==='verified').length],['buyer-awaiting',buyers.filter(b=>!b.verification_status||['unverified','pending'].includes(b.verification_status)).length],['buyer-countries',new Set(buyers.map(b=>String(b.destination_country||'').trim().toLowerCase()).filter(Boolean)).size]]){if($(id))$(id).textContent=value}
$('queue-summary').textContent=`${inquiries.filter(i=>i.status==='new').length} new · ${inquiries.filter(isDue).length} due follow-ups · ${inquiries.filter(i=>{const b=buyers.find(x=>x.id===i.buyer_id);return b&&b.verification_status!=='verified'}).length} inquiries linked to unverified buyers`;
document.querySelectorAll('.queue-filter').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
$('buyers').replaceChildren();$('buyer-table-body')?.replaceChildren();for(const b of buyers){if(buyerQuery&&![b.full_name,b.email,b.phone,b.company,b.destination_country,b.verification_status].some(s=>String(s||'').toLowerCase().includes(buyerQuery)))continue;const card=el('div',undefined,'record');const table=$('buyer-table-body');if(table){const tr=el('tr');const nameCell=el('td');nameCell.append(buyerLink(b));tr.append(nameCell);for(const value of [b.company||'—',b.destination_country||'—',b.email||'—',b.phone||'—'])tr.append(el('td',value));const verification=el('td');verification.append(el('span',statusName(b.verification_status),'verification-chip'+(b.verification_status==='verified'?' verified':'')));tr.append(verification);const action=el('td'),edit=el('button','Edit','outline');edit.onclick=()=>editor('buyer',b);if(!rep())action.append(edit);tr.append(action);table.append(tr)}card.append(buyerLink(b),el('small',[b.company,b.destination_country,b.verification_status].filter(Boolean).join(' · ')));const details=el('div',undefined,'buyer-contact');details.append(el('span',b.email||'No email'),el('span',b.phone||'No phone'),el('span',b.buyer_type||'Buyer type not set'));card.append(details);const btn=el('button','Edit','outline');btn.onclick=()=>editor('buyer',b);if(!rep())card.append(btn);$('buyers').append(card)}if(!$('buyers').childElementCount){const msg=buyers.length?'No matching buyers.':'No buyers yet.';$('buyers').append(el('p',msg));if($('buyer-table-body')){const tr=el('tr'),td=el('td',msg);td.colSpan=7;tr.append(td);$('buyer-table-body').append(tr)}}
$('inquiries').replaceChildren();for(const i of inquiries){const buyer=buyers.find(b=>b.id===i.buyer_id);if((ownerView==='mine'&&i.assigned_to!==currentUserId||ownerView==='unassigned'&&i.assigned_to)||!matchesView(i)||pipelineStatus!=='all'&&i.status!==pipelineStatus||followupView!=='all'&&followupKind(i)!==followupView)continue;if(q&&![i.vehicle_interest,i.status,statusName(i.status),reference(i),i.submission_id,i.message,buyer?.full_name].some(s=>String(s||'').toLowerCase().includes(q)))continue;const card=el('div',undefined,'record');const heading=el('div',undefined,'inquiry-heading');heading.append(el('strong',i.vehicle_interest||'General inquiry'),el('span',statusName(i.status),'status-chip status-'+(statusNames[i.status]?i.status:'unknown')));card.append(heading);
const seller=i.message?.startsWith('[SYNTHETIC STAGING / seller]');
if(seller){
 if(i.submission_id)card.append(el('small','Seller submission: '+i.submission_id));
 const panel=el('div'),toggle=el('button','Review seller details and photos');toggle.type='button';panel.hidden=true;
 toggle.onclick=async()=>{
 if(!panel.hidden){panel.hidden=true;panel.replaceChildren();toggle.textContent='Review seller details and photos';return}
 toggle.disabled=true;
 try{
 const {data,error}=await client.from('crm_staging_seller_photos').select('position,jpeg').eq('inquiry_id',i.id).order('position');
 if(!card.isConnected)return;
 panel.hidden=false;panel.replaceChildren();toggle.textContent='Hide seller details';
 const summary=el('p',i.message);summary.style.whiteSpace='pre-wrap';summary.style.overflowWrap='anywhere';panel.append(summary);
 if(error||!data||data.length!==Number(i.message.match(/Photos: (\d+)/)?.[1])){panel.append(el('p','Photos unavailable. Check assignment and MFA, then reopen.'));return}
 for(const photo of data){const image=el('img');image.src='data:image/jpeg;base64,'+photo.jpeg;image.alt='Seller photo '+photo.position;image.style.cssText='display:block;max-width:100%;height:auto;margin:12px 0';panel.append(image)}
 }catch{panel.hidden=false;panel.textContent='Unable to load photos. Close and retry.'}finally{toggle.disabled=false}
 };card.append(toggle,panel)
}
if(reference(i))card.append(el('small','Reference: '+reference(i)));const meta=el('div',undefined,'inquiry-meta');for(const [label,value] of [[seller?'Seller':'Buyer',buyer?.full_name||'Unlinked buyer'],['Verification',statusName(buyer?.verification_status)],['Assigned staff',ownerName(i.assigned_to)],['Follow-up',i.follow_up_at?new Date(i.follow_up_at).toLocaleDateString():'Not scheduled']]){const row=el('div');row.append(el('small',label),el('span',value));meta.append(row)}card.append(meta);const kind=followupKind(i);if(kind!=='none'){const badge=el('span',followupLabel(i),'followup-badge '+kind);card.append(badge)}const btn=el('button','Edit','outline');btn.onclick=()=>editor('inquiry',i);if(canEditInquiry(i))card.append(btn);if(reference(i))card.append(referenceCopy(i));if(i.buyer_id&&window.LakacheAcquisition?.enabled()){const action=el('button','Recommendations','crm-primary-action acq-inquiry-action');action.onclick=()=>window.LakacheAcquisition.open(client,i,reference(i));card.append(action)}$('inquiries').append(card)}if(!$('inquiries').childElementCount)$('inquiries').append(el('p','No matching inquiries.'))}
$('owner-filter').onchange=e=>{ownerView=e.target.value;render()};$('export-followups').onclick=exportFollowups;$('filter').oninput=render;$('buyer-filter').oninput=render;$('pipeline-status').onchange=e=>{pipelineStatus=e.target.value;render()};$('followup-filter').onchange=e=>{followupView=e.target.value;render()};
document.querySelectorAll('.queue-filter').forEach(b=>b.onclick=()=>{view=b.dataset.view;render()});$('refresh').onclick=load;
async function load(){const [b,i,s]=await Promise.all([client.from('crm_buyers').select('*').order('created_at',{ascending:false}).limit(500),client.from('crm_inquiries').select('*').order('created_at',{ascending:false}).limit(500),client.from('crm_admins').select('user_id').order('user_id')]);if(b.error||i.error||s.error){if(dashboardLoaded)return resetStaff();$('workspace-status').dataset.loaded='false';$('workspace-status').textContent='Refresh failed';notice('Unable to load CRM records: '+(b.error||i.error||s.error).message);return}const nextScope=scopeKey(i.data,b.data);
if(baseline!==null&&baseline!==nextScope)return resetStaff();
baseline=nextScope;
buyers=b.data;inquiries=i.data;staff=s.data;if(location.origin==='https://crm-preview.lakacheautos.com'&&typeof client.rpc==='function'){try{const directory=await client.rpc('crm_qa_representative_directory');if(!directory.error&&Array.isArray(directory.data)){const merged=new Map(staff.map(x=>[x.user_id,x]));for(const x of directory.data)if(typeof x.user_id==='string'&&typeof x.display_name==='string'&&x.display_name.length<=60)merged.set(x.user_id,x);staff=[...merged.values()];}}catch{}}dashboardLoaded=true;$('workspace-status').dataset.loaded='true';$('workspace-status').textContent='Updated '+new Date().toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});render();if($('app').dataset.workspace==='buyer-profile')await renderBuyerProfile()}
// Separate preview-only customer message inbox; staff authorization is enforced by the RPC.
const supportPreview=location.origin==='https://crm-preview.lakacheautos.com'&&config.url==='https://wxaktlpviyzwxhfqsexq.supabase.co';
let supportInboxEpoch=0;
function clearSupportInbox(){supportInboxEpoch++;$('support-inbox-list').replaceChildren();$('support-inbox-status').textContent='';if($('support-inbox').open)$('support-inbox').close();}
function supportCard(r){
 const card=el('article',undefined,'panel');card.style.marginBottom='12px';card.style.overflowWrap='anywhere';
 const heading=el('strong',r.subject),meta=el('p',r.quote_number+' · '+r.vehicle+' · '+new Date(r.created_at).toLocaleString());
 const body=el('p',r.message);body.style.whiteSpace='pre-wrap';
 const customer=el('p','Verified contact: '+([r.customer_email,r.customer_phone].filter(Boolean).join(' / ')||'Not available'));
 const notification=el('p','Email notification: '+({queued:'Queued',processing:'Processing',accepted:'Accepted by email provider',failed:'Failed',unknown:'Needs reconciliation'}[r.notification_state]||'Unknown'));
 const controls=el('div');controls.style.display='flex';controls.style.gap='8px';controls.style.flexWrap='wrap';
 const label=el('label','Status '),select=el('select');select.setAttribute('aria-label','Request status');for(const [value,name] of [['open','Open'],['in_progress','In progress'],['resolved','Resolved']]){const o=el('option',name);o.value=value;select.append(o);}select.value=r.status;label.append(select);
 const save=el('button','Update status','outline');save.type='button';save.onclick=async()=>{if(!admin||!supportPreview)return;save.disabled=true;try{const {data,error}=await client.rpc('crm_qa_update_support_status',{p_id:r.id,p_status:select.value});if(error||data!==true)throw Error();await loadSupportInbox();}catch{$('support-inbox-status').textContent='Could not update this request. Check authorization and try again.';save.disabled=false;}};
 controls.append(label,save);
 if(typeof r.customer_email==='string'&&/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(r.customer_email)){const reply=el('a','Reply by email');reply.href='mailto:'+r.customer_email+'?subject='+encodeURIComponent('Re: '+r.quote_number);controls.append(reply);const copy=el('button','Copy email','outline');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(r.customer_email);$('support-inbox-status').textContent='Email address copied.';}catch{$('support-inbox-status').textContent='Select and copy the verified email address.';}};controls.append(copy);}
 card.append(heading,meta,body,customer,notification,el('small','Request: '+r.id),controls);return card;
}
function communicationHistory(rows){
 const panel=el('details',undefined,'panel');
 panel.style.cssText='overflow-wrap:anywhere;margin-bottom:16px';
 const summary=el('summary','Communication history'+(rows?' ('+rows.length+')':''));
 summary.style.cssText='cursor:pointer;font-weight:700;padding:10px 0';
 panel.append(summary);
 if(!rows){panel.append(el('p','History unavailable. Refresh to try again.'));return panel;}
 if(!rows.length){panel.append(el('p','No recent activity on your assigned quotations.'));return panel;}
 const names={whatsapp:'WhatsApp · Practice signature',email:'Practice PDF · Customer email',email_owner:'Practice PDF · Office copy',support:'Support request · Staff email'};
 const labels={accepted:'Accepted by provider',blocked:'Blocked',queued:'Queued',processing:'Processing',unknown:'Needs review',sent:'Sent',delivered:'Delivered',read:'Read',failed:'Failed'};
 const stamp=t=>new Date(t).toLocaleString();
 panel.append(el('p','Latest 100 notifications for assigned quotations. Refresh for updates. Provider acceptance does not confirm delivery.'));
 for(const row of rows){
  const item=el('article');item.style.cssText='border-top:1px solid #8995a566;padding:14px 0';
  const status=el('strong',labels[row.state]||'Unknown');
  status.style.cssText='display:inline-block;padding:4px 8px;border-radius:6px;background:'+
   (['read','delivered'].includes(row.state)?'#dcfce7;color:#14532d':row.state==='failed'?'#fee2e2;color:#991b1b':'#e8eef6;color:#173953');
  const title=el('div');title.style.cssText='display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px';
  title.append(el('strong',names[row.channel]||'Notification'),status);
  item.append(title,el('p',row.quote_number+' · '+row.vehicle),el('small','Created '+stamp(row.created_at)+' · Updated '+stamp(row.updated_at)));
  if(row.events?.length){
   const list=el('ul');
   for(const event of row.events)list.append(el('li',(labels[event.state]||'Unknown')+' · '+stamp(event.at)));
   item.append(list);
  }
  item.append(el('div',(row.channel==='support'?'Request ':'Receipt ')+row.reference));panel.append(item);
 }
 return panel;
}
async function loadSupportInbox(){
 if(!supportPreview||!admin||!$('support-inbox').open)return;
 const token=++supportInboxEpoch,list=$('support-inbox-list'),status=$('support-inbox-status');
 const expanded=list.querySelector('details')?.open;
 list.replaceChildren();status.textContent='Loading messages…';
 const [requests,history]=await Promise.allSettled(['crm_qa_list_support','crm_qa_communication_history'].map(name=>client.rpc(name)));
 if(token!==supportInboxEpoch||!admin||!$('support-inbox').open)return;
 const rows=r=>r.status==='fulfilled'&&!r.value.error&&Array.isArray(r.value.data)?r.value.data:null;
 const data=rows(requests),panel=communicationHistory(rows(history));
 panel.open=!!expanded;list.append(panel);
 status.textContent=!data?'Messages unavailable. Check MFA and refresh.':data.length?data.length+' recent requests':'No messages assigned to you.';
 for(const r of data||[])list.append(supportCard(r));
}
$('support-inbox-open').hidden=!supportPreview;$('support-inbox-open').onclick=()=>{if(!admin||!supportPreview)return;$('support-inbox').showModal();loadSupportInbox();};
$('support-inbox-refresh').onclick=loadSupportInbox;$('support-inbox-close').onclick=clearSupportInbox;$('support-inbox').addEventListener('close',()=>{supportInboxEpoch++;$('support-inbox-list').replaceChildren();$('support-inbox-status').textContent='';});
client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')clearSupportInbox();});
async function promptStaffMfa(){
 const mfa=client.auth.mfa;
 const level=await mfa.getAuthenticatorAssuranceLevel();
 if(level.error||!level.data)throw Error('MFA unavailable');
 if(level.data.currentLevel==='aal2')return false;
 const factors=await mfa.listFactors();
 if(factors.error||!factors.data)throw Error('MFA unavailable');
 const factor=factors.data.totp.find(f=>f.status==='verified');
 if(!factor)return false; // Preserve first-time enrollment. RLS still requires AAL2.
 show('app',false);show('auth',true);show('login',false);show('forgot-password',false);
 $('login').reset();
 const form=el('form'),label=el('label','Six-digit authenticator code'),code=el('input');
 code.type='text';code.inputMode='numeric';code.autocomplete='one-time-code';code.pattern='[0-9]{6}';code.maxLength=6;code.required=true;
 const submit=el('button','Verify MFA'),cancel=el('button','Sign out'),msg=el('p','Enter the current code from your authenticator app.');
 msg.setAttribute('role','status');cancel.type='button';submit.type='submit';cancel.onclick=endStaffSession;
 label.append(code);form.append(msg,label,submit,cancel);$('auth').append(form);code.focus();
 form.onsubmit=async e=>{
  e.preventDefault();if(submit.disabled)return;
  submit.disabled=true;msg.textContent='Verifying…';
  try{
   const result=await mfa.challengeAndVerify({factorId:factor.id,code:code.value});
   if(result.error)throw Error('Rejected');
   location.reload();
  }catch{msg.textContent='Verification failed. Try a fresh code.';submit.disabled=false;code.focus()}
  finally{code.value=''}
 };
 return true;
}
async function state(){if(recovering)return;const {data:{user},error}=await client.auth.getUser();if(error||!user){admin=false;show('auth',true);show('app',false);show('logout',false);return}if(previewScope){
 try{const access=await staffCheck();if(!access.enabled)return endStaffSession();if(await promptStaffMfa())return;
 staffRole=access.staff_role??null;
 for(const id of ['add-buyer','add-inquiry','buyer-profile-edit','buyer-profile-new'])$(id).disabled=rep();}
 catch{show('app',false);notice('Staff access could not be checked. Reload to retry.');return}
}
const res=await client.from('crm_admins').select('user_id').eq('user_id',user.id).maybeSingle();if(res.error||!res.data){admin=false;await client.auth.signOut();show('auth',true);show('app',false);show('logout',false);notice('Access denied. This account is not an approved Lakache Auto administrator.');return}admin=true;dashboardLoaded=false;$('workspace-status').dataset.loaded='false';$('workspace-status').textContent='Loading records';currentUserId=user.id;window.LakacheAcquisition?.installMfaSetup(client);const name=String(user.user_metadata?.full_name||user.user_metadata?.name||(user.email?.toLowerCase()==='henryu@lakacheautos.com'?'Henry Udefi':user.email)||'Administrator').trim();$('profile-name').textContent=name;$('profile-name').title=user.email||'';document.querySelector('.profile .avatar').textContent=name.includes('@')?name.slice(0,2).toUpperCase():name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();document.querySelector('.profile small').textContent='Administrator · Signed in';show('auth',false);show('app',true);show('logout',true);await load()}
$('forgot-password').onclick=async()=>{const email=window.prompt('Enter your administrator email address:');if(!email)return;const {error}=await client.auth.resetPasswordForEmail(email.trim(),{redirectTo:recoveryRedirect});notice(error?'Unable to request reset: '+error.message:'If this email is registered, a password reset link will be sent.');};
$('recovery-form').onsubmit=async e=>{e.preventDefault();const form=new FormData(e.target),password=String(form.get('password')||'');if(password!==form.get('confirm')){notice('Passwords do not match.');return}if(password.length<12){notice('Use at least 12 characters.');return}const {error}=await client.auth.updateUser({password});if(error){notice('Password update failed: '+error.message);return}await client.auth.signOut();recovering=false;show('recovery',false);show('auth',true);notice('Password updated. Sign in with your new password.');history.replaceState(null,'',location.pathname+location.search);};
$('login').onsubmit=async e=>{e.preventDefault();notice('Signing in…');const form=new FormData(e.target);const {error}=await client.auth.signInWithPassword({email:form.get('email'),password:form.get('password')});if(error){notice('Sign-in failed: '+error.message);return}notice('');await state()};
$('logout').onclick=async()=>{await client.auth.signOut();admin=false;dashboardLoaded=false;currentUserId=null;selectedBuyer=null;profileRequest++;$('buyer-directory').click();show('app',false);show('logout',false);show('auth',true);notice('Signed out.')};await state();
})();

