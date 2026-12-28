// Public synthetic previews only. Never attach CRM data to this endpoint.
const host='preview-contact-center.lakache-crm-preview.pages.dev';
const demos=[
 ['In transit','2024 Toyota Highlander XLE',4,'Jan 16, 2027','No action needed. We’ll update the timeline when the vessel arrives.'],
 ['Delayed','2024 Toyota Highlander XLE',4,'Awaiting revised ETA','The sailing schedule changed. Wait for a confirmed arrival date before arranging pickup.'],
 ['At port','2017 Hyundai Santa Fe',5,'Dec 26, 2026','Coordinate clearance with your local agent. Customer delivery is still pending.'],
 ['Delivered','2024 MINI Countryman',6,'Dec 26, 2026','Customer handover confirmed. Your shipment is complete.']
];
export async function onRequest({request}){
 const url=new URL(request.url);
 const send=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex'}});
 if(url.hostname!==host||url.search||request.method!=='POST'||request.headers.get('origin')!==url.origin||request.headers.get('content-type')!=='application/json')return send({},403);
 const body=await request.json().catch(()=>null);
 if(!body||Object.keys(body).length!==1||!Number.isInteger(body.sample)||!demos[body.sample])return send({},403);
 const [status,vehicle,count,arrival,next]=demos[body.sample];
 const dates=['Nov 2, 2026','Nov 6, 2026','Nov 12, 2026','Nov 14, 2026','Dec 26, 2026','Dec 28, 2026'];
 return send({sample:true,status,vehicle,arrival,next,updated:'Dec 28, 2026',dates:dates.slice(0,count)});
}
