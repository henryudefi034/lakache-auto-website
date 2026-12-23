do $$ begin if current_setting('crm.preview_recipient_access',true) is distinct from 'synthetic-preview-only' then raise exception 'Explicit synthetic preview guard required';end if;end $$;
select cron.schedule('crm-qa-support-notify','* * * * *',$cron$
select net.http_post(url:='https://wxaktlpviyzwxhfqsexq.supabase.co/functions/v1/crm-qa-support-notify',headers:=jsonb_build_object('Content-Type','application/json','x-qa-worker-token',(select decrypted_secret from vault.decrypted_secrets where name='crm_qa_support_worker_token')),body:='{}'::jsonb,timeout_milliseconds:=55000)
where exists(select 1 from crm_qa_private.support_requests where notification_state='queued' or (notification_state='processing' and notification_updated_at<now()-interval '5 minutes'));
$cron$) where not exists(select 1 from cron.job where jobname='crm-qa-support-notify');
