import { createRecommendationHandler } from "./handler.mjs";
const base = Deno.env.get("SUPABASE_URL") || "";
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
Deno.serve(createRecommendationHandler({
 enabled: Deno.env.get("CRM_RECOMMENDATION_ENABLED")==="true" && !!key && !!base,
 origin: Deno.env.get("CRM_RECOMMENDATION_ORIGIN") || "",
 runGateway: async (body: Record<string, unknown>) => {
  const r=await fetch(base+"/rest/v1/rpc/crm_acquisition_gateway",{
    method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
    body:JSON.stringify(body),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)
  });
  if(!r.ok)throw Error("Gateway unavailable");
  return await r.json();
 }
}));
