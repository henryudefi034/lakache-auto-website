(async function () {
  'use strict';
  const $=id=>document.getElementById(id), show=(id,on)=>{$(id).hidden=!on};
  const notice=(msg,ok=false)=>{$('notice').textContent=msg;$('notice').classList.toggle('ok',ok)};
  const conf=window.LAKACHE_CRM_CONFIG;
  let client, factorId=null, setupKey='', busy=false, retired=false;
  function erase() {setupKey='';$('secret').textContent='';$('qr').removeAttribute('src');$('otp').value='';show('manual',false);show('setup',false);}
  function locked(msg) {factorId=null;erase();show('start',false);show('challenge',false);show('done',false);notice(msg);}
  function finish(){factorId=null;erase();show('challenge',false);show('start',false);show('done',true);notice('Authenticator verified for the production CRM.',true);}
  async function member(){
    const {data,error}=await client.auth.getUser();
    if(error||!data?.user)return false;
    const membership=await client.from('crm_admins').select('user_id').eq('user_id',data.user.id).maybeSingle();
    return !membership.error&&membership.data?.user_id===data.user.id;
  }
  async function status(){
    if(!await member()){locked('A current authorized CRM administrator session is required.');show('sign-in',true);return}
    const [a,f]=await Promise.all([client.auth.mfa.getAuthenticatorAssuranceLevel(),client.auth.mfa.listFactors()]);
    if(retired)return;
    if(a.error||f.error||!a.data||!f.data){locked('Security status is unavailable. Return to the CRM and retry.');return}
    const verified=(f.data.totp||[]).filter(x=>x.status==='verified');
    if(a.data.currentLevel==='aal2'&&verified.length){finish();return}
    if(verified.length){factorId=verified[0].id;show('challenge',true);notice('Your authenticator is enrolled. Enter its current code to verify this session.');return}
    show('start',true);notice('No verified authenticator is enrolled for this CRM account.');
  }
  if(location.origin!=='https://lakacheautos.com'||conf?.url?.replace(/\/$/,'')!=='https://nfjehygfkschbfnhigab.supabase.co'||!conf.publishableKey||!window.supabase){locked('Production CRM configuration could not be verified. No action was taken.');return}
  client=window.supabase.createClient(conf.url,conf.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
  window.addEventListener('pagehide',()=>{retired=true;factorId=null;erase();});
  $('show-key').onclick=()=>{if(!setupKey||busy)return;const visible=$('manual').hidden;$('secret').textContent=visible?setupKey:'';show('manual',visible);$('show-key').textContent=visible?'Hide manual setup key':'Show manual setup key';};
  $('enroll').onclick=async()=>{
    if(busy||retired)return;busy=true;$('enroll').disabled=true;
    try{
      if(!await member()){locked('Administrator session unavailable. Sign in again.');show('sign-in',true);return}
      const f=await client.auth.mfa.listFactors();if(f.error||!f.data)throw Error();
      if((f.data.totp||[]).some(x=>x.status==='verified')){show('start',false);await status();return}
      const r=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'Lakache CRM authenticator'});
      if(retired)return;if(r.error||!r.data?.id||!r.data.totp?.secret||!String(r.data.totp.qr_code||'').startsWith('data:image/svg+xml'))throw Error();
      factorId=r.data.id;setupKey=r.data.totp.secret;$('qr').src=r.data.totp.qr_code;
      show('start',false);show('setup',true);show('challenge',true);notice('Scan the QR code or use the manual key, then enter a current code.');
    }catch{locked('Setup could not be completed. Do not retry repeatedly; return to CRM and contact the administrator.');}
    finally{busy=false;$('enroll').disabled=false;}
  };
  $('challenge').onsubmit=async e=>{
    e.preventDefault();if(busy||retired||!factorId)return;
    const code=$('otp').value.trim();if(!/^\d{6}$/.test(code)){notice('Enter the six-digit code shown in your authenticator.');return}
    busy=true;$('verify').disabled=true;$('otp').value='';
    try{
      if(!await member()){locked('Administrator session unavailable. Sign in again.');show('sign-in',true);return}
      const r=await client.auth.mfa.challengeAndVerify({factorId,code});
      if(retired)return;if(r.error){notice('Verification failed. Wait for a new code and try again.');return}
      erase();show('challenge',false);
      const [a,f]=await Promise.all([client.auth.mfa.getAuthenticatorAssuranceLevel(),client.auth.mfa.listFactors()]);
      if(retired)return;if(!a.error&&a.data?.currentLevel==='aal2'&&!f.error&&(f.data?.totp||[]).some(x=>x.id===factorId&&x.status==='verified')){finish();return}
      locked('The expected assurance level could not be confirmed. Return to CRM and retry the check.');
    }catch{notice('Verification is unavailable. No successful verification has been confirmed.');}
    finally{busy=false;$('verify').disabled=false;}
  };
  try{await status();}catch{locked('Unable to check your current CRM session. Return to CRM and retry.');}
})();
