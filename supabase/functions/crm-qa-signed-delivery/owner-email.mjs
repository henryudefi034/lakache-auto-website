// Owner copy is always identical to the canonical archived customer PDF, never a re-render.
export async function validateOwnerArchive(job,subtle){
 if(job.recipient!=='henryu@lakacheautos.com'||job.snapshot?.customer_email===job.recipient||typeof job.snapshot?.customer_email!=='string'||job.snapshot?.document_version!=='qa-agreement-rehearsal-v2'||job.snapshot?.receipt_id!==job.receipt_id||typeof job.pdf_base64!=='string'||job.pdf_base64.length<100||job.pdf_base64.length>300000||!/^[A-Za-z0-9+/]+={0,2}$/.test(job.pdf_base64)||!/^[a-f0-9]{64}$/.test(job.document_sha256||''))throw Error('invalid owner archive');
 const raw=atob(job.pdf_base64);if(!raw.startsWith('%PDF-'))throw Error('invalid PDF');
 const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));const hash=Array.from(new Uint8Array(await subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==job.document_sha256)throw Error('archive integrity mismatch');return job.pdf_base64;
}
