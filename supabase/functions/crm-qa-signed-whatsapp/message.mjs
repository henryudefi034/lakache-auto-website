// Fixed Meta test sender and approved utility notification only. No document or PII in the payload beyond the authorized recipient.
export const PREVIEW='https://wxaktlpviyzwxhfqsexq.supabase.co';
export const META_ENDPOINT='https://graph.facebook.com/v25.0/1430148176848443/messages';
export const TEMPLATE='lakache_qa_agreement_signed';
export function payload(recipient){
 if(typeof recipient!=='string'||!/^\+[1-9][0-9]{7,14}$/.test(recipient))throw Error('invalid recipient');
 return {messaging_product:'whatsapp',recipient_type:'individual',to:recipient.slice(1),type:'template',template:{name:TEMPLATE,language:{code:'en_US'}}};
}
