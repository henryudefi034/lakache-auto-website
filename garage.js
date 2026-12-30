'use strict';
const $=id=>document.getElementById(id);
const base='https://wxaktlpviyzwxhfqsexq.supabase.co', key='sb_publishable_-niNCgJ6c23YBu2HIpFW-w_EWDH4j-w';
let token='',state=null,expires;
const car=$('car'), paths={gti:'gti',bmw550i:'bmw-550i',elantra2017:'elantra-2017'};
const initial=new URLSearchParams(location.search).get('car');
if(Object.hasOwn(paths,initial))car.value=initial;
function clear(){state=null;$('details').hidden=true;for(const id of ['number','historyText','records','level'])$(id).textContent=''}
function reset(){clear();token='';clearTimeout(expires);$('auth').hidden=false;$('logout').hidden=true;$('pw').value=''}
async function api(path,body){
 const r=await fetch(base+path,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 if(!r.ok)throw Error(String(r.status));
 const text=await r.text();return text?JSON.parse(text):null
}
async function work(fn){
 $('notice').textContent='Please wait…';
 const inputs=document.querySelectorAll('button,input,select');inputs.forEach(e=>e.disabled=true);
 try{await fn();if($('notice').textContent==='Please wait…')$('notice').textContent=''}
 catch(e){if(e.message==='401'||e.message==='403')reset();$('notice').textContent=e.message==='429'?'Too many attempts. Please wait before trying again.':'Could not complete this request. Check your email confirmation and sign-in details, then try again.'}
 finally{inputs.forEach(e=>e.disabled=false);$('quote').disabled=!!state?.requested}
}
async function action(op){
 const snapshot=token;
 const data=await api('/rest/v1/rpc/customer_vehicle_stage',{op,car:car.value});
 if(!token||snapshot!==token)return;
 clear();state=data;$('details').hidden=false;$('level').textContent=data.level;
 $('historyText').textContent=data.history;
 $('number').textContent=op==='vin'?data.vin||'VIN unavailable':'';
 $('reveal').textContent=op==='vin'?'Hide VIN':'Show full VIN';
 $('save').textContent=data.saved?'Remove from favorites':'Save to favorites';
 $('alert').textContent=data.alerts?'Remove alert preference':'Save price and availability alerts';
 $('quote').textContent=data.requested?'Quote request recorded':'Request a personalized quote';
 $('records').textContent=data.buyer?'':'Owner approval required for this vehicle.';
 if(data.buyer)for(const k of ['inspection','transaction','shipment']){
 const p=document.createElement('p');p.textContent=k[0].toUpperCase()+k.slice(1)+' — '+(data.buyer[k]||'No record available');$('records').append(p)}
}
function navigate(){clear();$('back').href='/vehicle-listing-'+paths[car.value]+'.html';if(token)work(()=>action('read'))}
navigate();car.onchange=navigate;
for(const id of ['signup','login'])$(id).onclick=()=>{
 if(!$('email').reportValidity()||!$('pw').reportValidity())return;
 const signup=id==='signup';
 if(signup&&$('pw').value.length<12){$('notice').textContent='Use at least 12 characters.';return}
 work(async()=>{
 const body={email:$('email').value.trim(),password:$('pw').value};$('pw').value='';
 const result=await api(signup?'/auth/v1/signup?redirect_to='+encodeURIComponent(location.origin+'/garage.html'):'/auth/v1/token?grant_type=password',body);
 if(!result?.access_token){$('notice').textContent='Check your test inbox for confirmation instructions, then sign in here.';return}
 token=result.access_token;expires=setTimeout(reset,Math.min(900,result.expires_in||900)*1000);
 $('logout').hidden=false;$('auth').hidden=true;
 await action('join')
 })
};
$('logout').onclick=()=>work(async()=>{try{await api('/auth/v1/logout?scope=local',{})}finally{reset()}});
$('reveal').onclick=()=>work(()=>action($('number').textContent?'read':'vin'));
$('save').onclick=()=>work(()=>action(state.saved?'remove':'save'));
$('alert').onclick=()=>work(()=>action(state.alerts?'unsubscribe':'subscribe'));
$('quote').onclick=()=>work(()=>action('quote'));
addEventListener('pagehide',reset);document.addEventListener('visibilitychange',()=>{if(document.hidden&&state){$('number').textContent='';$('reveal').textContent='Show full VIN'}});
if(location.hash){history.replaceState(null,'',location.pathname);$('notice').textContent='Sign in to continue. If verification expired, request a fresh link.'}
