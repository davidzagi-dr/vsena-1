create function public.fixture_assert(value boolean, message text) returns void language plpgsql
as $$begin if value is not true then raise exception 'Fixture failed: %',message; end if; end$$;

insert into public.zagorc_drive_connection(id,run_id,run_until)
values('zagorc','11111111-0000-4000-8000-000000000001',now()+interval '1 minute');
insert into public.zagorc_drive_objects(object_key,drive_id)
values('attachment-p/photo','fixture-file'),('print-pdf-project-p','fixture-pdf');
insert into public.business_data(id,revision,data) values('zagorc',1,
 '{"clients":[{"id":"c","name":"Synthetic client"}],
 "projects":[{"id":"p","measurements":{"TEST":{"qty":2}}}],
 "offers":[{"id":"o","number":"1","items":[{"qty":2,"price":50}]}],
 "invoices":[{"id":"i","number":"9","items":[{"qty":2,"price":50}]}],
 "calendarTasks":[{"id":"excluded"}],"trash":[]}'::jsonb);
insert into storage.objects(bucket_id,name,version,metadata) values
 ('project-attachments','p/photo','v1','{"size":12,"mimetype":"image/png"}'),
 ('project-attachments','backup-prints/projects/p.pdf','v1','{"size":12,"mimetype":"application/pdf"}'),
 ('project-attachments','unrelated/not-in-backup','v1','{"size":12,"mimetype":"image/png"}');
select public.fixture_assert(not has_schema_privilege('authenticated','zagorc_recovery','USAGE') and
 not has_function_privilege('authenticated','public.zagorc_drive_checkpoint(uuid,bigint,text,text[])','EXECUTE') and
 not has_function_privilege('anon','public.zagorc_drive_snapshot()','EXECUTE'),'recovery and checkpoint remain private');

-- Neither stale data nor an expired backup lease can initialize an empty history.
set role service_role;
do $$
begin
 perform public.zagorc_drive_checkpoint('11111111-0000-4000-8000-000000000001',0,'stale','{}');
 raise exception 'stale revision succeeded';
exception when no_data_found then null;
end
$$;
do $$
begin
 perform public.zagorc_drive_checkpoint('00000000-0000-4000-8000-000000000000',1,'unclaimed','{}');
 raise exception 'unclaimed backup succeeded';
exception when raise_exception then
 if sqlerrm <> 'Backup lease expired' then raise; end if;
end
$$;
reset role;
select public.fixture_assert(not exists(select 1 from public.zagorc_drive_versions)
 and (select last_success_at is null from public.zagorc_drive_connection where id='zagorc'),
 'failed fresh backup does not insert a checkpoint or mark success');

set role service_role;
select public.fixture_assert((select jsonb_array_length(public.zagorc_drive_snapshot()->'attachments')=1
 and jsonb_array_length(public.zagorc_drive_snapshot()->'printPdfs')=1),'snapshot selects only the project photo and exact-print PDF metadata');
select public.zagorc_drive_checkpoint('11111111-0000-4000-8000-000000000001',1,'before',array['attachment-p/photo','print-pdf-project-p']);
select public.zagorc_drive_checkpoint('11111111-0000-4000-8000-000000000001',1,'before',array['attachment-p/photo','print-pdf-project-p']);
reset role;
select public.fixture_assert((select count(*)=4 from zagorc_recovery.records),'unchanged checkpoint does not duplicate rows');
select public.fixture_assert((select count(*)=1 and min(drive_id)='@readable-checkpoint'
 from public.zagorc_drive_versions),'first run bootstraps exactly one current row; a retry uses the same row');
select public.fixture_assert((select last_success_at is not null from public.zagorc_drive_connection where id='zagorc'),
 'first completed copy records its successful time');

update public.business_data set revision=2,data=jsonb_set(jsonb_set(jsonb_set(data,'{projects,0,measurements,TEST,qty}','3'),'{invoices}','[]'),
 '{trash}','[{"type":"invoices","deletedAt":"2026-12-08T01:00:00Z","data":{"id":"i","number":"9","items":[{"qty":2,"price":50}]}}]') where id='zagorc';
set role service_role;
do $$
begin
 perform public.zagorc_drive_checkpoint('11111111-0000-4000-8000-000000000001',1,'stale','{}');
 raise exception 'stale revision succeeded';
exception when no_data_found then null;
end
$$;
select public.zagorc_drive_checkpoint('11111111-0000-4000-8000-000000000001',2,'after',array['print-pdf-project-p']);
reset role;
select public.fixture_assert((select payload #>> '{measurements,TEST,qty}'='2'
 from zagorc_recovery.as_of((select min(valid_from) from zagorc_recovery.records)) where kind='projects'),
 'restore reconstructs editable old measurements');
select public.fixture_assert((select payload #>> '{items,0,price}'='50'
 from zagorc_recovery.as_of((select min(valid_from) from zagorc_recovery.records)) where kind='invoices'),
 'restore reconstructs original invoice lines');
select public.fixture_assert((select payload #>> '{measurements,TEST,qty}'='3'
 from zagorc_recovery.as_of(clock_timestamp()) where kind='projects') and
 not exists(select 1 from zagorc_recovery.as_of(clock_timestamp()) where kind='invoices') and
 exists(select 1 from zagorc_recovery.as_of(clock_timestamp()) where kind='trash/invoices'),
 'restore after the edit reconstructs newer measurements and archived invoice');
select public.fixture_assert(not exists(select 1 from zagorc_recovery.records where kind='calendarTasks')
 and (select revision=2 from public.business_data where id='zagorc'),'restore query does not write business data or include excluded sections');
select public.fixture_assert(not exists(select 1 from public.zagorc_drive_expired_objects(now())),'recently removed photos are not eligible for pruning');
update public.zagorc_drive_objects set retired_at=now()-interval '31 days' where object_key='attachment-p/photo';
select public.fixture_assert((select count(*)=1 and min(object_key)='attachment-p/photo'
 from public.zagorc_drive_expired_objects(now())),'old unreferenced photo eligible while referenced printed PDF remains');
set role service_role;
select public.zagorc_drive_commit('11111111-0000-4000-8000-000000000001','fixture-legacy-manifest','legacy',array['print-pdf-project-p']);
select public.zagorc_drive_checkpoint('11111111-0000-4000-8000-000000000001',2,'existing',array['print-pdf-project-p']);
reset role;
select public.fixture_assert((select count(*)=1 and min(drive_id)='fixture-legacy-manifest' and min(fingerprint)='existing'
 from public.zagorc_drive_versions),'legacy real ID stays unchanged and the local marker never enters the remote cleanup queue');
select 'PASS: first copy on empty history, idempotent checkpoint and legacy transition.';
select 'PASS: historical editable snapshots, excluded data, revision checks, non-destructive reads, and isolated 30-day attachment retention.';

select public.fixture_assert(
 not has_function_privilege('authenticated','public.zagorc_drive_restore_trial()','EXECUTE')
 and not has_function_privilege('anon','public.zagorc_drive_restore_trial()','EXECUTE'),
 'only the service can read the trial');
set role service_role;
select public.fixture_assert(public.zagorc_drive_restore_trial() is null,'active backup cannot be verified');
reset role;
update public.zagorc_drive_connection set run_until=null,run_id=null where id='zagorc';
update public.zagorc_drive_objects set drive_id='uncommitted-change' where object_key='print-pdf-project-p';
update public.business_data set revision=3, data='{}'::jsonb where id='zagorc';
set role service_role;
select public.fixture_assert(public.zagorc_drive_restore_trial() #>> '{files,0,id}'='fixture-pdf',
 'unfinished run cannot replace the file in the frozen index');
select public.fixture_assert((select item #>> '{payload,measurements,TEST,qty}'='3'
 from jsonb_array_elements(public.zagorc_drive_restore_trial()->'records') item
 where item->>'kind'='projects'),'editable project comes from the recovery records');
reset role;
select public.fixture_assert((select revision=3 and data='{}'::jsonb from public.business_data where id='zagorc'),
 'trial never overwrites live records');
select 'PASS: private read-only restore trial uses the last committed files and records.';
