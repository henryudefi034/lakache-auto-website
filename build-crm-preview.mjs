// Preview only. Exclude this file from production.
import fs from 'node:fs';
const out='crm-preview-dist/';
if(!process.env.CF_PAGES_BRANCH?.startsWith('preview/'))throw Error('Unexpected preview branch');
fs.mkdirSync(out,{recursive:true});
for(const image of ['assets/lakache-header.css','assets/lakache-auto-logo-red-white.svg','images/builds/2021-lexus-gx460/2021-lexus-gx460-final-14.webp','images/builds/2021-lexus-gx460/2021-lexus-gx460-final-3.webp','images/export/port-vehicle-sourcing-illustration.webp','images/export/lakache-vehicle-sourcing.mp4']){
  if(!fs.existsSync(image))continue;fs.mkdirSync(out+image.slice(0,image.lastIndexOf('/')),{recursive:true});fs.copyFileSync(image,out+image);
}
const deliveryDir='images/deliveries/completed-20261227';
if(fs.existsSync(deliveryDir))fs.cpSync(deliveryDir,out+deliveryDir,{recursive:true});
const local=new Set(['international-buyers.html','contact.html']);
const links=html=>html.replace(/href="\/?([a-z0-9-]+\.html)(?=[#?"\s])/gi,(full,page)=>local.has(page)?'href="/'+page:'href="https://lakacheautos.com/'+page);
for(const file of ['international-buyers.html','contact.html'])fs.writeFileSync(out+file,links(fs.readFileSync(file,'utf8')));
fs.writeFileSync(out+'robots.txt','User-agent: *\nDisallow: /\n');
fs.writeFileSync(out+'_redirects','/ /international-buyers 302\n');
fs.writeFileSync(out+'_headers',`/*
  X-Robots-Tag: noindex, nofollow
  Referrer-Policy: no-referrer
  Cache-Control: no-store
  Content-Security-Policy: connect-src 'self' https://wxaktlpviyzwxhfqsexq.supabase.co https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; form-action 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
`);
