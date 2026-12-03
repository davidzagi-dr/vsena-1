create or replace function public.zagorc_drive_commit(p_run uuid, p_drive_id text, p_fingerprint text, p_keys text[])
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.zagorc_drive_connection
    where id = 'zagorc' and run_id = p_run and run_until > now() for update;
  if not found then raise exception 'Backup lease expired'; end if;

  if p_drive_id is not null then
    update public.zagorc_drive_versions
      set superseded_at = now()
      where superseded_at is null;
    insert into public.zagorc_drive_versions(drive_id, fingerprint, object_keys)
      values (p_drive_id, p_fingerprint, p_keys);
  else
    update public.zagorc_drive_versions
      set fingerprint = p_fingerprint,
          object_keys = p_keys,
          created_at = now()
      where superseded_at is null;
    if not found then
      raise exception 'Initial backup has no current version row';
    end if;
  end if;

  update public.zagorc_drive_connection
    set last_success_at = now()
    where id = 'zagorc' and run_id = p_run;
end;
$$;
