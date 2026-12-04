-- Age an omitted object from the first successful backup which omits it.
alter table public.zagorc_drive_objects add column if not exists retired_at timestamptz;
create or replace function public.zagorc_drive_update_retirement()
returns trigger language plpgsql set search_path='' as $$
begin
  update public.zagorc_drive_objects set retired_at=now()
    where retired_at is null and not (object_key=any(new.object_keys))
    and (object_key like 'print-pdf-%' or object_key like 'attachment-%');
  update public.zagorc_drive_objects set retired_at=null
    where retired_at is not null and object_key=any(new.object_keys);
  return new;
end; $$;
revoke all on function public.zagorc_drive_update_retirement() from public,anon,authenticated;
grant update(retired_at) on public.zagorc_drive_objects to service_role;
create trigger drive_retirement after insert or update of object_keys on public.zagorc_drive_versions
 for each row when (new.superseded_at is null) execute function public.zagorc_drive_update_retirement();
create or replace function public.zagorc_drive_expired_objects(p_cutoff timestamptz)
returns table(object_key text, drive_id text) language sql stable set search_path='' as $$
 select o.object_key,o.drive_id from public.zagorc_drive_objects o
 where o.retired_at < least(p_cutoff,now()-interval '30 days') and not exists
 (select from public.zagorc_drive_versions v where v.object_keys @> array[o.object_key])
 order by o.retired_at limit 100;
$$;