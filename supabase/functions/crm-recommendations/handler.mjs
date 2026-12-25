// No credentials, tokens or request bodies are logged here.
export function createRecommendationHandler({enabled,origin,runGateway}){
 return async function(request){
  const allowed=typeof origin==='string'&&/^https:\/\/[^/]+$/.test(origin)&&request.headers.get('origin')===origin;
  const headers={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Vary':'Origin','Content-Type':'application/json'};
  if(allowed)Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type'});
  const reply=(status,data={error:'Recommendation unavailable'})=>new Response(JSON.stringify(data),{status,headers:{...headers,...(status===429?{'Retry-After':'60'}:{})}});
  if(!enabled||!allowed)return reply(404);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return reply(405);
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return reply(415);
  if(Number(request.headers.get('content-length')||0)>8192)return reply(413);
  let body;
  try{
   const reader=request.body?.getReader();if(!reader)return reply(400);
   let size=0;const decoder=new TextDecoder('utf-8',{fatal:true});let raw='';
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return reply(413)}raw+=decoder.decode(value,{stream:true})}
   raw+=decoder.decode();body=JSON.parse(raw);
  }catch{return reply(400)}
  if(!body||typeof body!=='object'||Array.isArray(body)||!['review','respond'].includes(body.p_action)||typeof body.p_token!=='string'||!/^[a-f0-9]{64}$/.test(body.p_token))return reply(400);
  const keys=body.p_action==='review'?['p_action','p_token']:['p_action','p_token','p_candidate','p_response','p_message'];
  if(Object.keys(body).some(k=>!keys.includes(k)))return reply(400);
  if(body.p_action==='respond'&&(typeof body.p_candidate!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(body.p_candidate)||!['interested','more_information','declined'].includes(body.p_response)||typeof body.p_message!=='string'||[...body.p_message].length>1000))return reply(400);
  try{const result=await runGateway(body);if(result?.status===200)return reply(200,result.data);if([400,404,429].includes(result?.status))return reply(result.status);return reply(503)}catch{return reply(503)}
 };
}

// Shared by the deployed entry point and disposable real-PostgREST tests.
export function createGatewayClient(base,key){
 return async function(body){
  const r=await fetch(base+"/rest/v1/rpc/crm_acquisition_gateway",{
   method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
   body:JSON.stringify(body),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)
  });
  if(!r.ok)throw Error("Gateway unavailable");
  return await r.json();
 };
}
