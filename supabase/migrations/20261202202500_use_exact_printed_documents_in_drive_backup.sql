create policy "Zagorc backup PDF update" on storage.objects for update to authenticated using (bucket_id='project-attachments' and exists(select 1 from public.app_users where user_id=auth.uid())) with check (bucket_id='project-attachments' and exists(select 1 from public.app_users where user_id=auth.uid()));
create or replace function public.zagorc_drive_snapshot()
returns jsonb language sql stable security definer set search_path = '' as $$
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
  select jsonb_build_object('revision', revision, 'data', data,
    'attachments',
    (select coalesce(jsonb_agg(jsonb_build_object(
      'path', o.name, 'version', coalesce(o.version, o.updated_at::text),
      'size', (o.metadata->>'size')::bigint, 'type', o.metadata->>'mimetype'
    ) order by o.name), '[]'::jsonb)
    from storage.objects o join projects p on split_part(o.name, '/', 1) = p.id
    where o.bucket_id = 'project-attachments' and o.archived_at is null
      and o.is_delete_marker is not true),
    'printPdfs',
    (select coalesce(jsonb_agg(jsonb_build_object(
      'path',o.name,'version',coalesce(o.version,o.updated_at::text),
      'size',(o.metadata->>'size')::bigint,'type',o.metadata->>'mimetype'
    ) order by o.name),'[]'::jsonb)
    from storage.objects o where o.bucket_id='project-attachments'
      and o.name like 'backup-prints/%' and o.archived_at is null
      and o.is_delete_marker is not true))
  from selected;
$$;
