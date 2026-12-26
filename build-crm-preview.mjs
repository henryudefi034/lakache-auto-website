// Isolated public inventory QA, never merge this harness into main.
import fs from 'node:fs';
import path from 'node:path';
const out='crm-preview-dist';
const files=['index.html','cars-for-sale.html','vehicle-listing-gti.html','vehicle-listing-bmw-550i.html','vehicle-listing-elantra-2017.html','public-inventory.js','mobile.css','mobile.js','lakache-design-system.css','images/builds/2021-lexus-gx460/2021-lexus-gx460-final-14.webp','images/builds/2021-lexus-gx460/2021-lexus-gx460-final-3.webp'];
fs.rmSync(out,{recursive:true,force:true}); fs.mkdirSync(out);
for(const file of files){
 const dest=path.join(out,file); fs.mkdirSync(path.dirname(dest),{recursive:true});
 if(!fs.existsSync(file)&&file.startsWith('images/'))continue;
 if(!fs.existsSync(file))throw Error('Missing '+file);
 fs.copyFileSync(file,dest);
}
fs.writeFileSync(out+'/_headers','/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n');
fs.writeFileSync(out+'/robots.txt','User-agent: *\nDisallow: /\n');
fs.writeFileSync(out+'/404.html','<html><meta charset="utf-8"><title>Inventory QA only</title><p>Only the inventory pages are included in this read-only preview. No forms or CRM are deployed.</p><a href="/cars-for-sale.html">Inventory preview</a></html>');
console.log('Read-only inventory QA: 5 pages; no CRM, intake forms, or customer write operations.');