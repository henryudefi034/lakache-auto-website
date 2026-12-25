do $$ declare j jsonb; stage text; begin
 if (select count(*) from crm_qa_private.agreement_policy_drafts where version='legal-review-draft-v0.2' and not owner_approved and not counsel_approved and not real_issue_enabled and not sourcing_collection_enabled and not automatic_deductions_enabled)<>1 then raise exception 'Draft flags failed'; end if;
 if has_table_privilege('anon','crm_qa_private.agreement_policy_drafts','SELECT') or has_table_privilege('authenticated','crm_qa_private.agreement_policy_drafts','SELECT') or has_table_privilege('service_role','crm_qa_private.agreement_policy_drafts','UPDATE') then raise exception 'Draft exposed';end if;
 if has_function_privilege('anon','crm_qa_private.preview_refund_policy(text,numeric,numeric,boolean)','EXECUTE') or has_function_privilege('authenticated','crm_qa_private.preview_refund_policy(text,numeric,numeric,boolean)','EXECUTE') or has_function_privilege('service_role','crm_qa_private.preview_refund_policy(text,numeric,numeric,boolean)','EXECUTE') then raise exception 'Preview exposed';end if;
 begin update crm_qa_private.agreement_policy_drafts set proposed_refund_target_business_days=4; raise exception 'Mutation succeeded' using errcode='XX000'; exception when raise_exception then null; end;
 foreach stage in array array['before_work','sourcing','bid_lost','bid_pending','award_committed','transport_shipping','lakache_nonperformance'] loop
  j=crm_qa_private.preview_refund_policy(stage,30500,500,true);
  if j->>'decision'<>'full_refund_override' or (j->>'indicative_refund_usd')::numeric<>30000 or (j->>'automatic_deduction_usd')::numeric<>0 or (j->>'refund_authorized')::boolean then raise exception 'Mandatory full refund test failed %',stage;end if;
  j=crm_qa_private.preview_refund_policy(stage,30500,500,null);
  if j->>'decision'<>'legal_review_required' or j->>'indicative_refund_usd' is not null then raise exception 'Unknown applicability test failed %',stage;end if;
  j=crm_qa_private.preview_refund_policy(stage,30500,500,false);
  if stage='before_work' then
   if j->>'decision'<>'full_unused_funds_preview' or (j->>'indicative_refund_usd')::numeric<>30000 then raise exception 'Before work test failed';end if;
  elsif j->>'decision'<>'manual_review_required' or j->>'indicative_refund_usd' is not null then raise exception 'Manual review test failed %',stage;end if;
 end loop;
 begin perform crm_qa_private.preview_refund_policy('bid_lost',100,101,true); raise exception 'Over-refund accepted' using errcode='XX000'; exception when invalid_parameter_value then null;end;
 begin perform crm_qa_private.preview_refund_policy('bid_lost',100.001,0,true); raise exception 'Subcent allowed' using errcode='XX000'; exception when invalid_parameter_value then null;end;
 begin perform crm_qa_private.preview_refund_policy('bid_lost','NaN'::numeric,0,true); raise exception 'NaN allowed' using errcode='XX000'; exception when invalid_parameter_value then null;end;
 begin perform crm_qa_private.preview_refund_policy('unknown',100,0,true); raise exception 'Unknown stage accepted' using errcode='XX000'; exception when invalid_parameter_value then null;end;
 if (select count(*) from public.crm_acquisition_quote_issuances)<>0 or (select count(*) from public.crm_acquisition_agreement_evidence)<>0 or (select count(*) from public.crm_acquisition_refund_assessments)<>0 then raise exception 'Live records changed';end if;
 if (select count(*) from crm_qa_private.signed_delivery_outbox where state='accepted')<>4 then raise exception 'QA archive changed';end if;
end $$;
select '21 stage scenarios + 4 invalid input cases + ACL, immutable revision, existing records passed' as result;