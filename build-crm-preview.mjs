// Isolated static review only. Exclude this file from any release.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
if(process.env.CF_PAGES_BRANCH!=='preview/october-review-1230') throw Error('Review branch only')
const out='crm-preview-dist/'
mkdirSync(out+'assets',{recursive:true})
for(const file of ["ownership.html","build-vw-gti-2017.html","vehicle-listing-hyundai-elantra-gt.html","exclusive-panamera-gts.html","exclusive-cayenne-gts.html","exclusive-macan-s.html","builds.html","build-gti.html","build-bmw-550i.html","build-genesis-g80.html","build-lexus-gx460.html","cars-for-sale.html","vehicle-listing-gti.html","vehicle-listing-bmw-550i.html","vehicle-intake.html","international-buyers.html","shop.html","about.html","contact.html","privacy-policy.html","website-terms.html","vehicle-disclosures.html","index.html","vehicle-listing-elantra-2017.html","exclusive.html"]){
 let html=readFileSync(file,'utf8')
 .replace(/<body([^>]*)>/i,'<body$1><div style="background:#ffdf84;color:#151515;padding:7px;text-align:center;font:600 13px system-ui">STAGING · Sample prices · <a href="https://preview-contact-center.lakache-crm-preview.pages.dev/web06/portal" style="color:inherit;text-decoration:underline">Client Portal</a></div>')
 if(file==='vehicle-listing-bmw-550i.html'){
  // The isolated preview has one approved exterior photo and no inventory API.
  const start=html.indexOf('const ctrl=new AbortController(),timeout=')
  const end=html.indexOf('})();',start)
  if(start<0||end<start||!html.slice(start,end).includes('/api/inventory/bmw550i'))throw Error('Review BMW preview source')
  html=html.slice(0,start)+'approvedGallery(1);'+html.slice(end)
 }
 writeFileSync(out+file,html)
}
for(const file of ['assets/lakache-auto-logo-red-white.svg','assets/lakache-header.css','mobile.css','mobile.js','lakache-design-system.css','video-timeline.css','build-compare.css','build-compare.js','gallery.js','vehicle-gallery.js','vehicle-gallery.css'])copyFileSync(file,out+file)
const rows=['gti','bmw550i','elantra2017'].map((slug,i)=>({slug,currency:'USD',availability:i===2?'coming_soon':'available',price_cents:[2400000,1150000,null][i]}))
writeFileSync(out+'prices.json',JSON.stringify(rows))
writeFileSync(out+'public-inventory.js',readFileSync('public-inventory.js','utf8').replace(/^const endpoint = .*$/m,"const endpoint = '/prices.json';").replace(/^const publishableKey = .*$/m,"const publishableKey = 'sample';"))
for(const f of ['garage.html','garage.js'])copyFileSync(f,out+f)
writeFileSync(out+'_headers',"/*\n  X-Robots-Tag: noindex, nofollow\n  Content-Security-Policy: connect-src 'self' https://wxaktlpviyzwxhfqsexq.supabase.co; form-action 'none'; frame-src 'none'; object-src 'none'\n/garage*\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n  ! Content-Security-Policy\n  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; connect-src https://wxaktlpviyzwxhfqsexq.supabase.co; frame-ancestors 'none'; base-uri 'none'; form-action 'none'\n")
writeFileSync(out+'404.html','Preview only')
