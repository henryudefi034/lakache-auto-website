// Rehearsal PDF only. Never substitute new terms for a previously signed version.
const clean = v => String(v ?? '').replace(/[\u2013\u2014]/g,'-').replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/[^\x20-\x7e\n]/g,'?');
const esc = v => clean(v).replace(/([\\()])/g,'\\$1').replace(/\n/g,' ');
const usd = v => { const n=Number(v); if(!Number.isFinite(n)||n<0) throw Error('invalid amount'); return '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); };
function wrap(value,len=87){const lines=[];for(const p of clean(value).split('\n')){let line='';for(const word of p.split(/\s+/)){if(line && (line+' '+word).length>len){lines.push(line);line='';}while(word.length>len){throw Error('word too long');}line+=(line?' ':'')+word;}lines.push(line);}return lines;}
export function renderPracticePdf(s){
 if(s.document_version!=='qa-agreement-rehearsal-v1'||s.signer_name!=='QA Test Customer'||!s.vehicle?.includes('QA ONLY')||!s.document_text||!s.receipt_id||!Number.isFinite(Date.parse(s.signed_at)))throw Error('not a confirmed QA rehearsal');
 const sum=['purchase_usd','auction_usd','service_usd','inland_usd','shipping_usd','other_usd'].reduce((a,k)=>a+Number(s[k]),0);
 if(Math.abs(sum-Number(s.total_usd))>.005)throw Error('total mismatch');
 const lines=[
 ['LAKACHE AUTO',18],['PRACTICE ONLY - NOT A CONTRACT OR PAYMENT AUTHORIZATION',12],
 ['Vehicle quotation and practice signature receipt',14],['Quotation reference: '+s.quote_number,10],['Vehicle: '+s.vehicle,10],
 ['VIN: '+s.vin+' | Mileage: '+s.mileage+' '+s.mileage_unit+' | Title: '+s.title_status,10],
 ['Purchase method: '+s.purchase_method,10],['',10],
 ['Quotation summary (USD)',14],['Vehicle purchase: '+usd(s.purchase_usd),10],['Auction / seller fees: '+usd(s.auction_usd),10],
 ['Lakache Auto service fee: '+usd(s.service_usd),10],['Inland transportation: '+usd(s.inland_usd),10],['Ocean shipping: '+usd(s.shipping_usd),10],['Other expenses: '+usd(s.other_usd),10],
 ['Total: '+usd(s.total_usd),12],['Before purchase or bidding: '+usd(Number(s.purchase_usd)+Number(s.auction_usd)+Number(s.service_usd)),10],['',10],
 ['Exact reviewed rehearsal terms',14],...wrap(s.document_text).map(x=>[x,10]),['',10],
 ['Practice signature receipt',14],['Signer: '+s.signer_name,10],['Receipt: '+s.receipt_id,10],
 ['Agreement version: '+s.document_version,10],['Reviewed (UTC): '+new Date(s.recorded_at).toISOString(),10],
 ['Recorded (UTC): '+new Date(s.signed_at).toISOString(),10],['Consent: acknowledged non-binding practice signature.',10],
 ['No real agreement has been signed. No payment or purchase is authorized.',10]];
 const pages=[];let commands=[], y=740;
 for(const [str,size] of lines){if(y<62){pages.push(commands.join('\n'));commands=[];y=740;}if(str)commands.push('BT /F1 '+size+' Tf 46 '+y+' Td ('+esc(str)+') Tj ET');y-=size+6;}pages.push(commands.join('\n'));
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 const kids=[];for(const c of pages){const page=objects.length+1;const stream=page+1;kids.push(page+' 0 R');objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents '+stream+' 0 R >>','<< /Length '+c.length+' >>\nstream\n'+c+'\nendstream');}
 objects[1]='<< /Type /Pages /Count '+pages.length+' /Kids ['+kids.join(' ')+'] >>';
 let doc='%PDF-1.4\n';const off=[0];objects.forEach((obj,i)=>{off.push(doc.length);doc+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});const x=doc.length;doc+='xref\n0 '+off.length+'\n0000000000 65535 f \n'+off.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+off.length+' /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF\n';return new TextEncoder().encode(doc);
}
