// Isolated static review only. Exclude this file from any release.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
if(process.env.CF_PAGES_BRANCH!=='preview/october-review-1230') throw Error('Review branch only')
const out='crm-preview-dist/'
mkdirSync(out+'assets',{recursive:true})
for(const file of ["builds.html","build-gti.html","build-bmw-550i.html","build-genesis-g80.html","build-lexus-gx460.html","cars-for-sale.html","vehicle-listing-gti.html","vehicle-listing-bmw-550i.html","vehicle-intake.html","international-buyers.html","shop.html","about.html","contact.html","privacy-policy.html","website-terms.html","vehicle-disclosures.html","index.html","vehicle-listing-elantra-2017.html","exclusive.html"]){
 const html=readFileSync(file,'utf8').replace(/\b[A-HJ-NPR-Z0-9]{17}\b/g,v=>'•••••••••••'+v.slice(-6))
 .replace(/\?vin=•••••••••••[A-Z0-9]{6}/g,'')
 .replace(/<body([^>]*)>/i,'<body$1><div style="background:#ffdf84;color:#151515;padding:7px;text-align:center;font:600 13px system-ui">STAGING · Sample prices · <a href="https://preview-contact-center.lakache-crm-preview.pages.dev/web06/client#garage" style="color:inherit;text-decoration:underline">Customer portal · My Garage</a></div>')
 if(/\b[A-HJ-NPR-Z0-9]{17}\b/.test(html))throw Error('Unmasked identifier')
 writeFileSync(out+file,html)
}
for(const file of ['assets/lakache-auto-logo-red-white.svg','assets/lakache-header.css','mobile.css','mobile.js','lakache-design-system.css','video-timeline.css','build-compare.css','build-compare.js','gallery.js'])copyFileSync(file,out+file)
const rows=['gti','bmw550i','elantra2017'].map((slug,i)=>({slug,currency:'USD',availability:i===2?'coming_soon':'available',price_cents:[2400000,1150000,null][i]}))
writeFileSync(out+'prices.json',JSON.stringify(rows))
writeFileSync(out+'public-inventory.js',readFileSync('public-inventory.js','utf8').replace(/^const endpoint = .*$/m,"const endpoint = '/prices.json';").replace(/^const publishableKey = .*$/m,"const publishableKey = 'sample';"))
for(const f of ['garage.html','garage.js'])copyFileSync(f,out+f)
writeFileSync(out+'_headers',"/*\n  X-Robots-Tag: noindex, nofollow\n  Content-Security-Policy: connect-src 'self' https://wxaktlpviyzwxhfqsexq.supabase.co; form-action 'none'; frame-src 'none'; object-src 'none'\n/garage*\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n  ! Content-Security-Policy\n  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; connect-src https://wxaktlpviyzwxhfqsexq.supabase.co; frame-ancestors 'none'; base-uri 'none'; form-action 'none'\n")
writeFileSync(out+'404.html','Preview only')
