-- Bootstrap an incremental backup without a pre-existing legacy archive row.
-- The local marker is database bookkeeping, never a Google Drive file ID.
alter table public.zagorc_drive_versions
  add constraint zagorc_drive_local_checkpoint_not_a_revision
  check (drive_id <> '@readable-checkpoint' or superseded_at is null);

create or replace function public.zagorc_drive_commit(
  p_run uuid, p_drive_id text, p_fingerprint text, p_keys text[]
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  local_checkpoint constant text := '@readable-checkpoint';
begin
  perform 1 from public.zagorc_drive_connection
    where id = 'zagorc' and run_id = p_run and run_until > now() for update;
  if not found then raise exception 'Backup lease expired'; end if;

  if p_drive_id is not null then
    if p_drive_id = local_checkpoint then
      raise exception 'A Drive file ID must not be a local checkpoint marker';
    end if;
    -- The legacy path may still install a remote manifest. Drop only the
    -- database placeholder; never schedule it as a retired Drive object.
    delete from public.zagorc_drive_versions where drive_id = local_checkpoint;
    update public.zagorc_drive_versions
      set superseded_at = now()
      where superseded_at is null;
    insert into public.zagorc_drive_versions(drive_id, fingerprint, object_keys)
      values (p_drive_id, p_fingerprint, p_keys);
  else
    update public.zagorc_drive_versions
      set fingerprint = p_fingerprint, object_keys = p_keys, created_at = now()
      where superseded_at is null;
    if not found then
      insert into public.zagorc_drive_versions(drive_id, fingerprint, object_keys)
        values (local_checkpoint, p_fingerprint, p_keys);
    end if;
  end if;

  update public.zagorc_drive_connection
    set last_success_at = now()
    where id = 'zagorc' and run_id = p_run;
end;
$$;
