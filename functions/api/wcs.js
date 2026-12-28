// Preview only. No buyer input, leads or bookings. Never infer a terminal from a city.
const host='preview-contact-center.lakache-crm-preview.pages.dev';
const reply=(status,data={})=>Response.json({status,...data},{headers:{'Cache-Control':'no-store'}});
export async function onRequestGet({request,env}){
 const url=new URL(request.url);
 if(url.hostname!==host||url.search)return new Response(null,{status:404});
 const key=env.WCS_TEST_KEY;
 if(!key?.startsWith('wcs_test_'))return reply('pending');
 const get=async path=>{
  const r=await fetch('https://wcs-import.wcs-export.workers.dev/v1/'+path,{
   headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error('provider unavailable');
  return r.json();
 };
 try{
  // Set only after written confirmation of the exact terminal pair and container4 semantics.
  const port=env.WCS_OAKLAND_WAREHOUSE_ID, dest=env.WCS_TIN_CAN_NAME;
  if(!port||!dest||env.WCS_VERIFIED_LANE!=='OAKLAND-TINCAN-40HC-4-GAS')return reply('review');
  const cache=caches.default;
  const cached=await cache.match(request);
  if(cached)return reply('comparison',await cached.json());
  // Fixed Oakland pickup ZIP and four-car test load. Compare ocean only.
  const q=await get('quote?'+new URLSearchParams({origin:'94621',destination:'Lagos, Nigeria',port,dest_port:dest,cargo:'container4',enclosed:'0'}));
  const s=q.selected,c=q.credit;
  if(q.direction!=='export'||String(s?.id)!==port||q.destination?.port!==dest||
     !Number.isFinite(s.ocean)||s.ocean<=0||!c?.text||!c.url)return reply('review');
  const link=new URL(c.url);
  if(link.protocol!=='https:'||!['wcshipping.com','www.wcshipping.com'].includes(link.hostname))return reply('review');
  const data={ocean:s.ocean,credit:String(c.text),url:link.href,checked:new Date().toISOString()};
  await cache.put(request,Response.json(data,{headers:{'Cache-Control':'public,max-age=900'}}));
  return reply('comparison',data);
 }catch{return reply('unavailable')}
}
