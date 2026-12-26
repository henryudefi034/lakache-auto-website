// Lakache public inventory: read-only, no account/session required.
const endpoint = 'https://cryrefqhcesatxvknqny.supabase.co/rest/v1/cms_public_inventory?select=slug,availability,price_cents,currency';
const publishableKey = "sb_publishable_4tBf7UofPsEnIPbb-dDEdA_syeHEIsa";
const slugs = ['gti','bmw550i','elantra2017'];
const labels = {available:'AVAILABLE NOW',coming_soon:'COMING SOON',reserved:'RESERVED',sold:'SOLD',withdrawn:'NOT CURRENTLY LISTED'};
const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2,minimumFractionDigits:0});
const fallback = 'Availability not verified';
export function validate(rows) {
  if(!Array.isArray(rows)||rows.length!==3) throw Error('Incomplete catalog');
  const map = new Map();
  for(const r of rows) {
    if(!r||!slugs.includes(r.slug)||map.has(r.slug)||!Object.hasOwn(labels,r.availability)||r.currency!=='USD'
    ||(r.availability==='available' ? !Number.isSafeInteger(r.price_cents)||r.price_cents<1||r.price_cents>10000000000 : r.price_cents!==null)) throw Error('Invalid catalog');
    map.set(r.slug,r);
  }
  return map;
}
export function render(map, root=document) {
  for(const block of root.querySelectorAll('[data-catalog-slug]')) {
    const row=map?.get(block.dataset.catalogSlug), state=row?.availability;
    const price=state==='available'?money.format(row.price_cents/100):state==='coming_soon'?'To be announced':state?'Not listed':'Price not verified';
    const status=state?labels[state]:fallback;
    block.dataset.catalogState=state||'unverified';
    if(block.matches('[data-catalog-card]')) {
      block.hidden=state==='sold'||state==='withdrawn';
      block.dataset.catalogVisibility=block.hidden?'withdrawn':'visible';
      block.dataset.price=state==='available'?String(row.price_cents/100):'';
    }
    for(const e of block.querySelectorAll('[data-catalog-status]')) e.textContent=status;
    for(const e of block.querySelectorAll('[data-catalog-price]')) e.textContent=price;
    for(const e of block.querySelectorAll('[data-catalog-cta]')) {
      if(!e.dataset.catalogOriginal)e.dataset.catalogOriginal=e.textContent;
      e.hidden=!(state==='available'||state==='coming_soon');
      e.textContent=state==='coming_soon'?'REQUEST AN UPDATE →':e.dataset.catalogOriginal;
    }
    for(const e of block.querySelectorAll('[data-catalog-description]')) e.textContent=state==='coming_soon'?'This vehicle is being prepared for its inventory release. No asking price has been published.':state==='available'?'This vehicle is currently available for eligible wholesale inquiries.':state==='reserved'?'This vehicle is currently reserved.':state==='sold'?'This vehicle has been sold. Its documented history remains available.':state==='withdrawn'?'This vehicle is no longer listed for sale.':'Current availability could not be verified. Please check again later.';
  }
  root.dispatchEvent(new Event('lakache-catalog-update'));
}
let loading=false;
async function refresh() {
 if(loading||document.visibilityState==='hidden')return;
 loading=true;
 const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),6000);
 try {
   const res=await fetch(endpoint,{headers:{apikey:publishableKey,Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal:ctrl.signal});
   if(!res.ok)throw Error('Catalog unavailable');
   const body=await res.text();if(body.length>4096)throw Error('Catalog response too large');
   render(validate(JSON.parse(body)));
 } catch {render(null);}
 finally {clearTimeout(timer);loading=false;}
}
if(typeof document!=='undefined'){
 refresh();
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
 window.addEventListener('focus',refresh);
 setInterval(()=>{if(document.visibilityState==='visible')refresh();},30000);
}
