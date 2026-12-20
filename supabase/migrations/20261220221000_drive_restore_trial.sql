-- Keep a frozen file index inside the database transaction that commits the
-- recovery records. A later interrupted upload may already change the live index.
alter table public.zagorc_drive_versions add column recovery_files jsonb, add column recovery_counts jsonb;
create function public.zagorc_capture_drive_files()
returns trigger language plpgsql security invoker set search_path='' as $$
declare snap jsonb;
begin
 snap := public.zagorc_drive_snapshot();
 select jsonb_object_agg(section,case when jsonb_typeof(snap->'data'->section)='array' then jsonb_array_length(snap->'data'->section) end) ||
  jsonb_build_object('attachments',(select coalesce(jsonb_agg('attachment-'||(a->>'path')),'[]'::jsonb) from jsonb_array_elements(snap->'attachments') a))
 into new.recovery_counts from unnest(array['clients','projects','offers','invoices','trash']) section;
 select coalesce(jsonb_agg(jsonb_build_object('key',k,'id',o.drive_id,'hash',o.content_hash)
   order by k),'[]'::jsonb) into new.recovery_files
 from unnest(new.object_keys) as selected(k)
 left join public.zagorc_drive_objects o on o.object_key=k
 where k not like 'archive-%';
 return new;
end $$;
revoke all on function public.zagorc_capture_drive_files() from public,anon,authenticated;
create trigger capture_recovery_files before insert or update of object_keys
 on public.zagorc_drive_versions for each row when (new.superseded_at is null)
 execute function public.zagorc_capture_drive_files();

-- Private, read-only projection of the last successful copy. Never use live
-- business_data when reconstructing the trial, even after an interrupted run.
create function public.zagorc_drive_restore_trial()
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
   'stamp', v.created_at, 'expected',v.recovery_counts, 'files',v.recovery_files,
   'records',coalesce((select jsonb_agg(jsonb_build_object(
    'kind',r.kind,'id',r.record_id,'payload',r.payload) order by r.kind,r.record_id)
    from zagorc_recovery.records r where r.valid_until is null),'[]'::jsonb)
 )
 from public.zagorc_drive_versions v
 join public.zagorc_drive_connection c on c.id='zagorc'
 where v.superseded_at is null and v.recovery_files is not null
   and c.last_success_at=v.created_at and (c.run_until is null or c.run_until<=now());
$$;
revoke all on function public.zagorc_drive_restore_trial() from public,anon,authenticated;
grant execute on function public.zagorc_drive_restore_trial() to service_role;
