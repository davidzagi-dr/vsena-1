-- Store changed source records at successful Drive checkpoints so PDF files
-- are not needed to reconstruct editable measurements, lines, or contacts.
create schema if not exists zagorc_recovery;
revoke all on schema zagorc_recovery from public,anon,authenticated;
create table zagorc_recovery.records (
 kind text not null, record_id text not null, payload jsonb not null,
 valid_from timestamptz not null, valid_until timestamptz,
 primary key(kind,record_id,valid_from)
);
create unique index records_current on zagorc_recovery.records(kind,record_id) where valid_until is null;
create table public.zagorc_drive_pins (
 drive_id text not null, revision_id text not null, retain_until timestamptz not null,
 primary key(drive_id,revision_id)
);
alter table public.zagorc_drive_pins enable row level security;
revoke all on public.zagorc_drive_pins from public,anon,authenticated;
grant select,insert,update,delete on public.zagorc_drive_pins to service_role;
grant usage on schema zagorc_recovery to service_role;
grant select,insert,update,delete on zagorc_recovery.records to service_role;
create function public.zagorc_drive_checkpoint(p_run uuid,p_revision bigint,p_fingerprint text,p_keys text[])
returns void language plpgsql security invoker set search_path='' as $$
declare src jsonb; stamp timestamptz := clock_timestamp(); incoming jsonb;
begin
 select snap->'data' into strict src from (select public.zagorc_drive_snapshot() snap) s
 where (snap->>'revision')::bigint=p_revision;
 perform public.zagorc_drive_commit(p_run,null,p_fingerprint,p_keys);
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into incoming from (
 select section as kind,item->>'id' as id,item as payload from
 unnest(array['clients','projects','offers','invoices']) section,
 lateral jsonb_array_elements(coalesce(src->section,'[]')) item
 union all select 'trash/'||(item->>'type'),(item->'data'->>'id')||'/'||(item->>'deletedAt'),item from
 jsonb_array_elements(coalesce(src->'trash','[]')) item
 where item->>'type' in ('clients','projects','project','offers','invoices')) x;
 update zagorc_recovery.records r set valid_until=stamp where valid_until is null and not exists
 (select from jsonb_to_recordset(incoming) i(kind text,id text,payload jsonb) where (i.kind,i.id,i.payload)=(r.kind,r.record_id,r.payload));
 insert into zagorc_recovery.records(kind,record_id,payload,valid_from)
 select i.kind,i.id,i.payload,stamp from jsonb_to_recordset(incoming) i(kind text,id text,payload jsonb) where i.id is not null and not exists
 (select from zagorc_recovery.records r where (r.kind,r.record_id)=(i.kind,i.id) and valid_until is null);
 delete from zagorc_recovery.records where valid_until < stamp-interval '30 days';
end; $$;
revoke all on function public.zagorc_drive_checkpoint(uuid,bigint,text,text[]) from public,anon,authenticated;
grant execute on function public.zagorc_drive_checkpoint(uuid,bigint,text,text[]) to service_role;
create function zagorc_recovery.as_of(p_time timestamptz)
returns table(kind text,record_id text,payload jsonb) language sql stable set search_path='' as $$
 select r.kind,r.record_id,r.payload from zagorc_recovery.records r
 where r.valid_from<=p_time and (r.valid_until is null or r.valid_until>p_time);
$$;
revoke all on function zagorc_recovery.as_of(timestamptz) from public,anon,authenticated;