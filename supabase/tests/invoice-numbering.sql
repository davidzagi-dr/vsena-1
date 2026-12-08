-- Run in a new disposable PostgreSQL database. The fixture uses no external services.
begin;
create schema auth;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('fixture.uid',true),'')::uuid$$;
create table public.app_users(user_id uuid primary key);
create table public.business_data(id text primary key,data jsonb,revision bigint,updated_at timestamptz);
insert into public.app_users values ('00000000-0000-0000-0000-000000000001');
\ir ../migrations/20261208051816_preserve_issued_invoice_numbers.sql
do $$
declare
  yr text := to_char(now() at time zone 'Europe/Ljubljana','YY');
  snapshot jsonb; issued jsonb;
begin
  snapshot := jsonb_build_object('invoices',jsonb_build_array(jsonb_build_object('id','draft','status','Osnutek')),
    'trash',jsonb_build_array(jsonb_build_object('type','invoices','data',jsonb_build_object('id','archived','number','003-'||yr,
    'correctionHistory',jsonb_build_array(jsonb_build_object('original',jsonb_build_object('number','0008-'||yr)))))));
  insert into public.business_data values ('zagorc',snapshot,0,now());
  begin
    perform public.zagorc_issue_invoice('draft',0); raise exception 'Unauthorized issue succeeded';
  exception when others then if sqlerrm<>'ACCESS_DENIED' then raise; end if; end;
  perform set_config('fixture.uid','00000000-0000-0000-0000-000000000001',true);
  issued:=public.zagorc_issue_invoice('draft',0);
  if issued#>>'{data,invoices,0,number}'<>'009-'||yr or issued#>>'{data,invoices,0,status}'<>'Poslano'
    or issued#>>'{data,invoices,0,issuedAt}' is null then raise exception 'Invalid issued invoice'; end if;
  if public.zagorc_issue_invoice('draft',1)<>issued then raise exception 'Retry changed the invoice'; end if;
  begin
    perform public.zagorc_issue_invoice('draft',0); raise exception 'Stale revision accepted';
  exception when others then if sqlerrm<>'SYNC_CONFLICT' then raise; end if; end;
  begin
    update public.business_data set data=jsonb_set(data,'{invoices,0,number}',to_jsonb('008-'||yr)) where id='zagorc';
    raise exception 'Archived number reused';
  exception when others then if sqlerrm<>'INVOICE_NUMBER_IN_USE' then raise; end if; end;
  if (select revision from public.business_data where id='zagorc')<>1 then raise exception 'Unexpected revision'; end if;
end;
$$;
rollback;
