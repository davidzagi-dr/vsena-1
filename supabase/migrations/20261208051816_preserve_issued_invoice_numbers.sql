-- A document retains its number while archived and after an explicit correction.
-- This helper only examines the JSON argument. It does not read business tables.
create function public.zagorc_invoice_numbers(payload jsonb)
returns table (document_id text, number text)
language sql immutable set search_path = '' as $$
  with invoices as (
    select value as doc from jsonb_array_elements(nullif(payload->'invoices', 'null'::jsonb))
    union all
    select value->'data' from jsonb_array_elements(nullif(payload->'trash', 'null'::jsonb)) where value->>'type' = 'invoices'
  )
  select distinct doc->>'id', regexp_replace(btrim(n), '^0+([0-9])', '\1')
  from invoices cross join lateral (
    select doc->>'number' as n
    union all
    select value->'original'->>'number' from jsonb_array_elements(nullif(doc->'correctionHistory', 'null'::jsonb))
  ) numbers
  where coalesce(btrim(n), '') <> '' and doc->>'id' is not null;
$$;

-- Durable reservations are independent of a document's retention in the JSON.
-- Multiple owners are kept only for historical collisions discovered during backfill;
-- refusing to keep those owners would require renumbering already issued documents.
create table public.zagorc_invoice_number_reservations (
  workspace_id text not null,
  number text not null,
  document_id text not null,
  primary key (workspace_id, number, document_id)
);
alter table public.zagorc_invoice_number_reservations enable row level security;
revoke all on table public.zagorc_invoice_number_reservations from public;
do $permissions$
declare role_name text;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if exists (select 1 from pg_roles where rolname=role_name) then
      execute format('revoke all on table public.zagorc_invoice_number_reservations from %I',role_name);
    end if;
  end loop;
end;
$permissions$;

create function public.zagorc_check_invoice_numbers()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.id not in ('zagorc','windows-test') then return new; end if;
  if tg_op = 'UPDATE' then
    if old.id = new.id
       and old.data->'invoices' is not distinct from new.data->'invoices'
       and old.data->'trash' is not distinct from new.data->'trash' then return new; end if;
  end if;

  -- business_data has one row/lock per workspace, serializing changes to claims.
  -- Unchanged legacy collisions are tolerated; a fresh conflicting owner is not.
  if exists (
    with after_numbers as (select * from public.zagorc_invoice_numbers(new.data)),
      before_numbers as (
        select * from public.zagorc_invoice_numbers(case when tg_op='UPDATE' and old.id=new.id then old.data end)
      ),
      added as (select * from after_numbers except select * from before_numbers)
    select 1 from added a
      join public.zagorc_invoice_number_reservations r
        on r.workspace_id=new.id and r.number=a.number and r.document_id<>a.document_id
    union all
    select 1 from added a join after_numbers b on a.number=b.number and a.document_id<>b.document_id
  ) then raise exception 'INVOICE_NUMBER_IN_USE'; end if;

  insert into public.zagorc_invoice_number_reservations(workspace_id,number,document_id)
  select new.id,n.number,n.document_id from public.zagorc_invoice_numbers(new.data) n
  on conflict do nothing;
  return new;
end;
$$;
revoke execute on function public.zagorc_check_invoice_numbers() from public;

-- AFTER avoids creating claims for an INSERT skipped by ON CONFLICT DO NOTHING.
create trigger zagorc_check_invoice_numbers after insert or update of data, id on public.business_data
for each row execute function public.zagorc_check_invoice_numbers();

insert into public.zagorc_invoice_number_reservations(workspace_id,number,document_id)
select b.id,n.number,n.document_id
from public.business_data b cross join lateral public.zagorc_invoice_numbers(b.data) n
where b.id in ('zagorc','windows-test')
on conflict do nothing;

-- Preserve the published RPC signature, existing grants, row lock and revision checks.
create or replace function public.zagorc_issue_invoice(p_invoice text, p_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  snapshot jsonb;
  revision_before bigint;
  invoice jsonb;
  item_index integer;
  year_suffix text := to_char(now() at time zone 'Europe/Ljubljana','YY');
  next_sequence numeric;
  assigned text;
begin
  if auth.uid() is null or not exists(select 1 from public.app_users where user_id=auth.uid()) then
    raise exception 'ACCESS_DENIED';
  end if;
  select data,revision into snapshot,revision_before from public.business_data where id='zagorc' for update;
  if not found or revision_before is distinct from p_revision then raise exception 'SYNC_CONFLICT'; end if;
  select value,(ordinality-1)::integer into invoice,item_index
  from jsonb_array_elements(snapshot->'invoices') with ordinality where value->>'id'=p_invoice;
  if invoice is null then raise exception 'INVOICE_NOT_FOUND'; end if;
  if coalesce(invoice->>'number','')<>'' then return jsonb_build_object('data',snapshot,'revision',revision_before); end if;
  if invoice->>'status' is distinct from 'Osnutek' then raise exception 'NOT_DRAFT'; end if;

  select coalesce(max(split_part(number,'-',1)::numeric),0)+1 into next_sequence
  from public.zagorc_invoice_number_reservations where workspace_id='zagorc' and number ~ ('^[0-9]+-'||year_suffix||'
  assigned := lpad(next_sequence::text,greatest(3,length(next_sequence::text)),'0')||'-'||year_suffix;
  invoice := invoice||jsonb_build_object('number',assigned,'status','Poslano','issuedAt',now());
  snapshot := jsonb_set(snapshot,array['invoices',item_index::text],invoice);
  update public.business_data set data=snapshot,revision=revision_before+1,updated_at=now() where id='zagorc';
  return jsonb_build_object('data',snapshot,'revision',revision_before+1);
end;
$$;
);
  assigned := lpad(next_sequence::text,greatest(3,length(next_sequence::text)),'0')||'-'||year_suffix;
  invoice := invoice||jsonb_build_object('number',assigned,'status','Poslano','issuedAt',now());
  snapshot := jsonb_set(snapshot,array['invoices',item_index::text],invoice);
  update public.business_data set data=snapshot,revision=revision_before+1,updated_at=now() where id='zagorc';
  return jsonb_build_object('data',snapshot,'revision',revision_before+1);
end;
$$;
