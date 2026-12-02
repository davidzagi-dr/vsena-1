alter table public.zagorc_drive_connection
  add column last_success_at timestamptz,
  add column backup_error text,
  add column run_id uuid,
  add column run_until timestamptz;

create table public.zagorc_drive_objects (
  object_key text primary key,
  drive_id text not null unique,
  created_at timestamptz not null default now()
);
create table public.zagorc_drive_versions (
  drive_id text primary key,
  fingerprint text not null,
  object_keys text[] not null,
  created_at timestamptz not null default now(),
  superseded_at timestamptz
);
create unique index zagorc_drive_current_version
  on public.zagorc_drive_versions ((true)) where superseded_at is null;
alter table public.zagorc_drive_objects enable row level security;
alter table public.zagorc_drive_versions enable row level security;
revoke all on public.zagorc_drive_objects, public.zagorc_drive_versions from public, anon, authenticated;
grant select, insert, delete on public.zagorc_drive_objects, public.zagorc_drive_versions to service_role;

create function public.zagorc_drive_snapshot()
returns jsonb language sql stable set search_path = '' as $$
  with source as (
    select data, revision from public.business_data where id = 'zagorc'
  ), selected as (
    select revision, jsonb_build_object(
      'clients', data->'clients', 'projects', data->'projects',
      'offers', data->'offers', 'invoices', data->'invoices',
      'trash', (select coalesce(jsonb_agg(item), '[]'::jsonb)
        from jsonb_array_elements(coalesce(data->'trash','[]'::jsonb)) item
        where item->>'type' in ('project','projects','clients','offers','invoices'))
    ) as data from source
  ), projects as (
    select item->>'id' as id from selected, jsonb_array_elements(data->'projects') item
    union
    select item->'data'->>'id' from selected, jsonb_array_elements(data->'trash') item
    where item->>'type' in ('project','projects')
  )
  select jsonb_build_object('revision', revision, 'data', data, 'attachments',
    (select coalesce(jsonb_agg(jsonb_build_object(
      'path', o.name, 'version', coalesce(o.version, o.updated_at::text),
      'size', (o.metadata->>'size')::bigint, 'type', o.metadata->>'mimetype'
    ) order by o.name), '[]'::jsonb)
    from storage.objects o join projects p on split_part(o.name, '/', 1) = p.id
    where o.bucket_id = 'project-attachments' and o.archived_at is null
      and o.is_delete_marker is not true))
  from selected;
$$;

create function public.zagorc_drive_claim(p_run uuid, p_scheduled_secret text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_scheduled_secret is not null and not exists (
    select 1 from vault.decrypted_secrets
    where name = 'zagorc_drive_scheduler' and decrypted_secret = p_scheduled_secret
  ) then
    raise insufficient_privilege;
  end if;
  update public.zagorc_drive_connection
  set run_id = p_run, run_until = now() + interval '4 minutes', backup_error = null
  where id = 'zagorc' and (run_until is null or run_until <= now());
  return found;
end;
$$;

create function public.zagorc_drive_commit(p_run uuid, p_drive_id text, p_fingerprint text, p_keys text[])
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.zagorc_drive_connection
    where id = 'zagorc' and run_id = p_run and run_until > now() for update;
  if not found then raise exception 'Backup lease expired'; end if;
  if p_drive_id is not null then
    update public.zagorc_drive_versions set superseded_at = now() where superseded_at is null;
    insert into public.zagorc_drive_versions(drive_id, fingerprint, object_keys)
      values (p_drive_id, p_fingerprint, p_keys);
  end if;
  update public.zagorc_drive_connection set last_success_at = now()
    where id = 'zagorc' and run_id = p_run;
end;
$$;

create function public.zagorc_drive_expired_objects(p_cutoff timestamptz)
returns table(object_key text, drive_id text) language sql stable set search_path = '' as $$
  select o.object_key, o.drive_id from public.zagorc_drive_objects o
  where o.created_at < p_cutoff and not exists (
    select 1 from public.zagorc_drive_versions v where v.object_keys @> array[o.object_key]
  )
  order by o.created_at limit 100;
$$;

revoke all on function public.zagorc_drive_snapshot(), public.zagorc_drive_claim(uuid,text),
  public.zagorc_drive_commit(uuid,text,text,text[]), public.zagorc_drive_expired_objects(timestamptz)
  from public, anon, authenticated;
grant execute on function public.zagorc_drive_snapshot(), public.zagorc_drive_claim(uuid,text),
  public.zagorc_drive_commit(uuid,text,text,text[]), public.zagorc_drive_expired_objects(timestamptz)
  to service_role;

select vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  'zagorc_drive_scheduler')
where not exists (select 1 from vault.secrets where name = 'zagorc_drive_scheduler');

-- Match Ljubljana local time across DST. On the spring transition use 03:00,
-- when 02:00 does not exist. During the autumn transition use the first 02:00.
select cron.schedule('zagorc-drive-backup', '0 0,1 * * *', $cron$
  select net.http_post(
    url := 'https://hxvwahlwcyztwzomfupy.supabase.co/functions/v1/drive-backup',
    headers := jsonb_build_object('Content-Type','application/json',
      'X-Zagorc-Scheduler', (select decrypted_secret from vault.decrypted_secrets
        where name = 'zagorc_drive_scheduler')),
    body := '{"action":"scheduled"}'::jsonb,
    timeout_milliseconds := 10000
  )
  where (
      (extract(hour from current_timestamp at time zone 'Europe/Ljubljana') = 2
        and extract(hour from (current_timestamp - interval '1 hour') at time zone 'Europe/Ljubljana') <> 2)
      or (extract(hour from current_timestamp at time zone 'Europe/Ljubljana') = 3
        and extract(hour from (current_timestamp - interval '1 hour') at time zone 'Europe/Ljubljana') = 1)
    );
$cron$);
