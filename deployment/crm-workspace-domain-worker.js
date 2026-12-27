// Deploy only to the approved CRM custom hostname once the new workspace and MFA gates pass.
// The Worker serves public application shell assets only; Supabase handles authenticated data.
const ORIGIN='https://lakacheautos.com';
const ROUTES=new Map([
 ['/', '/crm-workspace.html'], ['/crm','/crm-workspace.html'], ['/crm.html','/crm-workspace.html'],
 ['/crm-workspace.html','/crm-workspace.html'], ['/crm-workspace.js','/crm-workspace.js'],
 ['/crm-workspace-ui.js','/crm-workspace-ui.js'], ['/crm-workspace.css','/crm-workspace.css'],
 ['/crm.css','/crm.css'], ['/crm-config.js','/crm-config.js']
]);
export default {async fetch(request){
 const url=new URL(request.url);
 if(url.hostname!=='crm.lakacheautos.com'||!['GET','HEAD'].includes(request.method)||!ROUTES.has(url.pathname))return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
 const target=new URL(ROUTES.get(url.pathname),ORIGIN);
 // Do not forward credentials, authorization, recovery fragments or arbitrary query params.
 const response=await fetch(target.toString(),{method:request.method,redirect:'manual',headers:{Accept:request.headers.get('Accept')||'*/*'},cf:{cacheTtl:0,cacheEverything:false}});
 if(!response.ok)return new Response('CRM temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
 const headers=new Headers(response.headers);
 headers.delete('Set-Cookie');headers.delete('Location');headers.set('Cache-Control','no-store');
 headers.set('X-Content-Type-Options','nosniff');headers.set('X-Frame-Options','DENY');headers.set('Referrer-Policy','no-referrer');headers.set('X-Robots-Tag','noindex, nofollow');
 return new Response(response.body,{status:response.status,headers});
}};
