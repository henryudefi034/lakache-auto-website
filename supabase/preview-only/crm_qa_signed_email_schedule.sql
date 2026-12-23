-- Hosted staging only, after owner confirms email attachment received/opened.
begin;
do $$ begin
 if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then
  raise exception 'Explicit synthetic-only deployment guard required';
 end if;
end $$;
select cron.schedule('crm-qa-signed-email-delivery','* * * * *',$cron$
select net.http_post(url:='https://wxaktlpviyzwxhfqsexq.supabase.co/functions/v1/crm-qa-signed-delivery', headers:=jsonb_build_object('Content-Type','application/json','x-qa-worker-token',(select decrypted_secret from vault.decrypted_secrets where name='crm_qa_signed_delivery_worker_token')), body:='{}'::jsonb, timeout_milliseconds:=55000) where exists (select 1 from crm_qa_private.signed_delivery_config where singleton and enabled) and exists (select 1 from crm_qa_private.signed_delivery_outbox where channel='email' and state='queued');
$cron$) where not exists(select 1 from cron.job where jobname='crm-qa-signed-email-delivery');
commit;
