import { createRecommendationHandler, createGatewayClient } from "./handler.mjs";
const base = Deno.env.get("SUPABASE_URL") || "";
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
Deno.serve(createRecommendationHandler({
 enabled: Deno.env.get("CRM_RECOMMENDATION_ENABLED")==="true" && !!key && !!base,
 origin: Deno.env.get("CRM_RECOMMENDATION_ORIGIN") || "",
 runGateway: createGatewayClient(base,key)
}));
