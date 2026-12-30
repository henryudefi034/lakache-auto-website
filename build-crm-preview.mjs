// Temporary hosting build. Never deploy this branch to production.
import {createHash} from 'node:crypto';
import fs from 'node:fs';
const out='crm-preview-dist';
const origin='https://crm-preview.lakacheautos.com';
const url='https://wxaktlpviyzwxhfqsexq.supabase.co';
const files=['la-staff.svg','crm.html','crm.css','crm.js','crm-acquisition.css','crm-acquisition.js','vehicle-recommendations.html','vehicle-recommendations.css','vehicle-recommendations.js','crm-customer-quote.html','crm-customer-quote.css','crm-customer-quote.js','crm-customer-quote-config.js'];
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out);
for(const f of files){fs.copyFileSync(f,out+'/'+f)}
const config={url,publishableKey:"sb_publishable_-niNCgJ6c23YBu2HIpFW-w_EWDH4j-w",acquisitionEnabled:true,quoteDraftEnabled:true,transactionDashboardEnabled:true,numberedQuotePreparationEnabled:true,numberedQuoteReviewEnabled:true,customerQuotePreviewEnabled:true,staffMfaEnrollmentEnabled:true,acquisitionOrigin:origin,acquisitionProjectUrl:url};
fs.writeFileSync(out+'/crm-config.js','// Preview only; no production fallback.\nwindow.LAKACHE_CRM_CONFIG=location.origin==='+JSON.stringify(origin)+'?'+JSON.stringify(config)+':{};\n');
// Enable the recipient-bound synthetic portal only in this isolated hosting build.
fs.writeFileSync(out+'/crm-customer-quote-config.js','// Synthetic preview only.\nwindow.LAKACHE_CUSTOMER_QUOTE_CONFIG=Object.freeze('+JSON.stringify({enabled:true,mode:'preview',url,publishableKey:config.publishableKey})+');\n');
for(const f of ['crm.html','vehicle-recommendations.html']){
 const p=out+'/'+f;
 let html=fs.readFileSync(p,'utf8');
 // External style keeps the customer page CSP intact.
 html=html.replace('</head>','<link rel="stylesheet" href="preview-banner.css"></head>').replace(/<body([^>]*)>/,'<body$1><aside class="preview-warning" role="note">STAGING — Synthetic test data only. Do not enter real customer information.</aside>');
 fs.writeFileSync(p,html);
}
fs.writeFileSync(out+'/preview-banner.css','.preview-warning{box-sizing:border-box;background:#fff3cd;color:#614500;text-align:center;font:600 14px/1.4 system-ui;padding:12px 16px;position:relative;z-index:2}');
// Authorize only the exact inline scripts shipped in the preview staff page.
const staffHtml=fs.readFileSync(out+'/crm.html','utf8').replace(/\r\n?/g,'\n');
const hashes=Array.from(staffHtml.matchAll(/<script>([\s\S]*?)<\/script>/gi),m=>"'sha256-"+createHash('sha256').update(m[1]).digest('base64')+"'");
const policy="default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.min.js "+hashes.join(' ')+"; script-src-attr 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: "+url+"; connect-src 'self' "+url+" "+url.replace('https:', 'wss:')+"; upgrade-insecure-requests";
fs.writeFileSync(out+'/_headers','/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Strict-Transport-Security: max-age=86400\n  Content-Security-Policy: '+policy+'\n');
fs.writeFileSync(out+'/_redirects','/ /crm.html 302\n');
fs.writeFileSync(out+'/robots.txt','User-agent: *\nDisallow: /\n');
console.log('Isolated CRM preview build: '+files.length+' application files');
