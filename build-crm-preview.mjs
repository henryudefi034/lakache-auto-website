// Preview only. Exclude this file from production.
import fs from 'node:fs';
const out='crm-preview-dist/';
if(process.env.CF_PAGES_BRANCH!=='preview/vehicle-request-20261228')throw Error('Unexpected preview branch');
fs.mkdirSync(out,{recursive:true});
for(const image of ['assets/lakache-header.css','assets/lakache-auto-logo-red-white.svg','images/builds/2021-lexus-gx460/2021-lexus-gx460-final-14.webp','images/builds/2021-lexus-gx460/2021-lexus-gx460-final-3.webp','images/export/port-vehicle-sourcing-illustration.webp','images/export/lakache-vehicle-sourcing.mp4']){
  fs.mkdirSync(out+image.slice(0,image.lastIndexOf('/')),{recursive:true});fs.copyFileSync(image,out+image);
}
fs.cpSync('images/deliveries','crm-preview-dist/images/deliveries',{recursive:true});
for(const file of ['international-buyers.html','contact.html'])fs.copyFileSync('web06/'+file,out+file);
fs.writeFileSync(out+'robots.txt','User-agent: *\nDisallow: /\n');
fs.writeFileSync(out+'_redirects','/ /international-buyers 302\n');
fs.writeFileSync(out+'_headers',`/*
  X-Robots-Tag: noindex, nofollow
  Referrer-Policy: no-referrer
  Cache-Control: no-store
  Content-Security-Policy: connect-src 'self' https://wxaktlpviyzwxhfqsexq.supabase.co https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; form-action 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
`);
