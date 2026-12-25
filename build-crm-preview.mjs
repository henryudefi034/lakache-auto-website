// Isolated Contact Center hosting build. This branch must never be merged to main.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const out='crm-preview-dist';
fs.rmSync(out,{recursive:true,force:true}); fs.mkdirSync(out);
const page=fs.readFileSync('contact.html','utf8').replace(/\r\n?/g,'\n');
fs.writeFileSync(out+'/contact.html',page);
const hashes=[...page.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m=>"'sha256-"+createHash('sha256').update(m[1]).digest('base64')+"'");
const csp="default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; script-src "+hashes.join(' ')+" https://challenges.cloudflare.com; script-src-attr 'none'; style-src 'unsafe-inline'; img-src https://media.lakacheautos.com https://lakacheautos.com data:; connect-src https://wxaktlpviyzwxhfqsexq.supabase.co https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; upgrade-insecure-requests";
fs.writeFileSync(out+'/_headers','/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Content-Security-Policy: '+csp+'\n');
fs.writeFileSync(out+'/_redirects','/ /contact.html 302\n');
fs.writeFileSync(out+'/robots.txt','User-agent: *\nDisallow: /\n');
console.log('Isolated Contact Center build; only contact page published');
