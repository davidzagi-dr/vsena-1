alter table public.zagorc_drive_objects add column content_hash text;
grant update (content_hash) on public.zagorc_drive_objects to service_role;
