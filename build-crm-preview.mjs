// Preview only. Exclude this file from production.
import fs from 'node:fs';
const out='crm-preview-dist/';
if(process.env.CF_PAGES_BRANCH!=='preview/logo-review-20261228')throw Error('Unexpected preview branch');
fs.mkdirSync(out,{recursive:true});
for(const image of ['assets/lakache-header.css','assets/lakache-auto-logo-red-white.svg','images/builds/2021-lexus-gx460/2021-lexus-gx460-final-14.webp','images/builds/2021-lexus-gx460/2021-lexus-gx460-final-3.webp','images/export/port-vehicle-sourcing-illustration.webp','images/export/lakache-vehicle-sourcing.mp4']){
  fs.mkdirSync(out+image.slice(0,image.lastIndexOf('/')),{recursive:true});fs.copyFileSync(image,out+image);
}
const deliveryDir='images/deliveries/completed-20261227';
fs.cpSync(deliveryDir,out+deliveryDir,{recursive:true});
const local=new Set(['index.html','international-buyers.html','contact.html']);
const links=html=>html.replace(/href="\/?([a-z0-9-]+\.html)(?=[#?"\s])/gi,(full,page)=>local.has(page)?'href="/'+page:'href="https://lakacheautos.com/'+page);
const noindex='<meta name="robots" content="noindex,nofollow">';
for(const page of ['index.html','international-buyers.html']){
 const html=links(fs.readFileSync(page,'utf8')).replace(/<meta charset[^>]*>/i,'$&'+noindex);
 fs.writeFileSync(out+page,html);
}
const guard='<script>document.addEventListener("submit",event=>{event.preventDefault();event.stopImmediatePropagation();alert("Preview only. No inquiry was sent.")},true)</script>';
const contact=links(fs.readFileSync('contact.html','utf8')).replace(/<head[^>]*>/i,'$&'+guard+noindex).replace(/<body[^>]*>/i,'$&<div style="background:#ffe7aa;color:#161616;padding:12px;text-align:center">Staging preview · Submissions disabled</div>');
fs.writeFileSync(out+'contact.html',contact);
for(const file of ['mobile.css','mobile.js','lakache-design-system.css','public-inventory.js'])if(fs.existsSync(file))fs.copyFileSync(file,out+file);
fs.writeFileSync(out+'_headers',"/*\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n  Content-Security-Policy: connect-src 'none'; form-action 'none'; frame-src 'none'\n");
fs.writeFileSync(out+'robots.txt','User-agent: *\nDisallow: /\n');
fs.writeFileSync(out+'404.html','<a href="/international-buyers.html">Back to International Buyers</a>');
