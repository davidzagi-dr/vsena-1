create table public.zagorc_push_preferences (
 user_id uuid primary key references public.app_users(user_id) on delete cascade,
 rules jsonb not null default '{}'
);
create table public.zagorc_push_devices (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.app_users(user_id) on delete cascade,
 endpoint text not null unique, keys jsonb not null, active boolean not null default true
);
create table public.zagorc_push_receipts (
 device_id uuid not null references public.zagorc_push_devices(id) on delete cascade,
 event_key text not null, claimed_at timestamptz not null default now(), delivered boolean not null default false,
 primary key(device_id,event_key)
);
alter table public.zagorc_push_preferences enable row level security;
alter table public.zagorc_push_devices enable row level security;
alter table public.zagorc_push_receipts enable row level security;
revoke all on public.zagorc_push_preferences,public.zagorc_push_devices,public.zagorc_push_receipts from public,anon,authenticated;
grant select,insert,update on public.zagorc_push_preferences,public.zagorc_push_devices,public.zagorc_push_receipts to service_role;
create function public.zagorc_push_claim(p_device uuid,p_key text)
returns boolean language sql set search_path='' as $$
 with claimed as (
 insert into public.zagorc_push_receipts(device_id,event_key) values(p_device,p_key)
 on conflict (device_id,event_key) do update set claimed_at=now()
 where not public.zagorc_push_receipts.delivered and public.zagorc_push_receipts.claimed_at < now()-interval '10 minutes'
 returning 1) select exists(select from claimed);
$$;
create function public.zagorc_push_vapid(p_initial jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare keys jsonb;
begin
 perform pg_advisory_xact_lock(485169230);
 select decrypted_secret::jsonb into keys from vault.decrypted_secrets where name='zagorc_web_push_vapid';
 if keys is null and p_initial is not null then
   perform vault.create_secret(p_initial::text,'zagorc_web_push_vapid'); keys:=p_initial;
 end if;
 return keys;
end; $$;
create function public.zagorc_push_tick_allowed(p_secret text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from vault.decrypted_secrets where name='zagorc_push_scheduler' and decrypted_secret=p_secret)
$$;
create function public.zagorc_push_events() returns table(kind text,id text,event_date text)
language sql stable security definer set search_path='' as $$
 with s as (select data from public.business_data where id='zagorc')
 select k,p->>'id',p->>'deadline' from s,jsonb_array_elements(data->'projects')p, unnest(array['project','deadline']) k
 where coalesce(p->>'status','')<>'Zaključeno'
 union all
 select case when t->>'important'='true' then 'important' else 'task' end,t->>'id',t->>'date'
 from s,jsonb_array_elements(data->'calendarTasks')t
 union all
 select 'invoice',i->>'id',coalesce(nullif(i->>'dueDate',''),i->>'due') from s,jsonb_array_elements(data->'invoices')i
 where nullif(i->>'number','') is not null and coalesce(i->>'status','') not in ('Plačano','Osnutek','Storniran')
 union all
 select 'backup','zagorc',coalesce(last_success_at,connected_at)::text from public.zagorc_drive_connection
 where backup_error is not null or run_until<=now() or coalesce(last_success_at,connected_at)<now()-interval '26 hours';
$$;
revoke all on function public.zagorc_push_claim(uuid,text), public.zagorc_push_vapid(jsonb),public.zagorc_push_tick_allowed(text),public.zagorc_push_events() from public,anon,authenticated;
grant execute on function public.zagorc_push_claim(uuid,text), public.zagorc_push_vapid(jsonb),public.zagorc_push_tick_allowed(text),public.zagorc_push_events() to service_role;
do $$ begin
 if not exists(select from vault.secrets where name='zagorc_push_scheduler') then
 perform vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'zagorc_push_scheduler');
 end if;
end $$;