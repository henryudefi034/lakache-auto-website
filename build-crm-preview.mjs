// Preview only. Exclude this file from production.
import fs from 'node:fs';
const out='crm-preview-dist/';
const page='international-buyers.html';
if(process.env.CF_PAGES_BRANCH!=='preview/international-buyers-20261227')throw Error('Unexpected preview branch');
fs.mkdirSync(out,{recursive:true});
const image='images/builds/2021-lexus-gx460/2021-lexus-gx460-final-14.webp';
fs.mkdirSync(out+image.slice(0,image.lastIndexOf('/')),{recursive:true});
fs.copyFileSync(image,out+image);
const html=fs.readFileSync(page,'utf8').replace(/href="\/(?!contact\.html)/g,'href="https://lakacheautos.com/');
fs.writeFileSync(out+page,html);
fs.writeFileSync(out+'index.html',html);
const guard='<script>document.addEventListener("submit",event=>{event.preventDefault();event.stopImmediatePropagation();alert("Preview only. No inquiry was sent.")},true)</script>';
const contact=fs.readFileSync('contact.html','utf8').replace(/<head[^>]*>/i,'$&'+guard).replace(/<body[^>]*>/i,'$&<div style="background:#ffe7aa;color:#161616;padding:12px;text-align:center">Staging preview · Submissions disabled</div>').replace(/href="(?!https?:|mailto:|tel:|#|\?|international-buyers.html)([a-z-]+\.html)/g,'href="https://lakacheautos.com/$1');
fs.writeFileSync(out+'contact.html',contact);
for(const file of ['mobile.css','mobile.js','lakache-design-system.css'])if(fs.existsSync(file))fs.copyFileSync(file,out+file);
fs.writeFileSync(out+'_headers','/*\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n  Content-Security-Policy: connect-src \'none\'; form-action \'none\'; frame-src \'none\'\n');
fs.writeFileSync(out+'robots.txt','User-agent: *\nDisallow: /\n');
fs.writeFileSync(out+'404.html','<a href="/international-buyers.html">Back to International Buyers</a>');
