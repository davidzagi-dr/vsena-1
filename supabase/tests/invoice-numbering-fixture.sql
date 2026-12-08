\set ON_ERROR_STOP on
DO $guard$
BEGIN
  IF current_database() <> 'zagorc_invoice_regression'
     OR to_regclass('public.business_data') IS NOT NULL
     OR to_regnamespace('auth') IS NOT NULL THEN
    RAISE EXCEPTION 'Use a fresh disposable local TCP PostgreSQL database named zagorc_invoice_regression';
  END IF;
END;
$guard$;

BEGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE TABLE public.app_users (user_id uuid PRIMARY KEY);
CREATE TABLE public.business_data (id text PRIMARY KEY, data jsonb NOT NULL, revision bigint NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.business_data (id, data, revision)
VALUES ('windows-test', '{"invoices":[{"id":"legacy-a","number":"001-24"},{"id":"legacy-b","number":"1-24"}],"trash":[]}',0);
\ir ../migrations/20261208051816_preserve_issued_invoice_numbers.sql

INSERT INTO public.app_users VALUES ('10000000-0000-4000-8000-000000000001'), ('10000000-0000-4000-8000-000000000002');
INSERT INTO public.business_data (id, data, revision) VALUES ('zagorc', '{"invoices":[],"trash":[]}', 0);

CREATE FUNCTION public.test_assert(ok boolean, label text) RETURNS void LANGUAGE plpgsql
AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'TEST FAILED: %', label; END IF; END $$;

DO $tests$
DECLARE
  suffix text := to_char(now() AT TIME ZONE 'Europe/Ljubljana', 'YY');
  prior_suffix text := to_char((now() AT TIME ZONE 'Europe/Ljubljana') - interval '1 year', 'YY');
  draft jsonb := '{"id":"draft-a","number":"","status":"Osnutek"}';
  trash_item jsonb;
  result jsonb;
  rev bigint;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000099',true);
  BEGIN
    PERFORM public.zagorc_issue_invoice('draft-a',0);
    RAISE EXCEPTION 'unapproved user reached the RPC';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'ACCESS_DENIED' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
  trash_item := jsonb_build_object('type','invoices','data',jsonb_build_object('id','archived','number','1001-'||suffix));
  UPDATE public.business_data SET data=jsonb_build_object(
    'invoices',jsonb_build_array(
       draft, jsonb_build_object('id','previous-year','number','99999-'||prior_suffix),
       jsonb_build_object('id','current','number','999-'||suffix),
       jsonb_build_object('id','corrected','number','998-'||suffix,
         'correctionHistory',jsonb_build_array(jsonb_build_object('original',jsonb_build_object('number','1002-'||suffix))))
    ),'trash',jsonb_build_array(trash_item)) WHERE id='zagorc';
  PERFORM public.test_assert((SELECT data->'invoices'->0->>'number' FROM public.business_data WHERE id='zagorc')='', 'draft remains unnumbered before issue');
  result := public.zagorc_issue_invoice('draft-a',0);
  PERFORM public.test_assert(result->'data'->'invoices'->0->>'number'='1003-'||suffix, 'archives and original corrections reserve numbers; prior year ignored');
  PERFORM public.test_assert(result->'data'->'invoices'->0->>'status'='Poslano', 'draft transitions to issued');
  PERFORM public.test_assert((result->>'revision')::bigint=1, 'issue increments revision once');
  PERFORM public.test_assert(public.zagorc_issue_invoice('draft-a',1)=result, 'idempotent repeat retains number and revision');
  BEGIN
    PERFORM public.zagorc_issue_invoice('draft-a',0);
    RAISE EXCEPTION 'stale revision succeeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'SYNC_CONFLICT' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.business_data SET data=jsonb_set(data,'{invoices}',data->'invoices'||
      jsonb_build_array(jsonb_build_object('id','bad-collision','number','001001-'||suffix))) WHERE id='zagorc';
    RAISE EXCEPTION 'duplicate write succeeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'INVOICE_NUMBER_IN_USE' THEN RAISE; END IF;
  END;
  UPDATE public.business_data SET data=jsonb_set(jsonb_set(data,'{trash}','[]'),'{invoices}',
    data->'invoices'||jsonb_build_array(trash_item->'data')) WHERE id='zagorc';
  PERFORM public.test_assert((SELECT data->'invoices'->4->>'number' FROM public.business_data WHERE id='zagorc')='1001-'||suffix,
    'restoring an archived invoice preserves its original number');

  PERFORM public.test_assert((SELECT count(*) FROM public.zagorc_invoice_number_reservations
    WHERE workspace_id='windows-test' AND number='1-24')=2,'backfill preserves both legacy owners');
  UPDATE public.business_data SET data=data||'{"projects":[]}'::jsonb WHERE id='windows-test';
  UPDATE public.business_data SET data=jsonb_set(data,'{invoices,1,number}','"002-24"') WHERE id='windows-test';
  BEGIN
    UPDATE public.business_data SET data=jsonb_set(data,'{invoices}',data->'invoices'||
      '[{"id":"legacy-c","number":"0001-24"}]'::jsonb) WHERE id='windows-test';
    RAISE EXCEPTION 'legacy historical claim was recycled';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'INVOICE_NUMBER_IN_USE' THEN RAISE; END IF;
  END;

  -- Retain the successful baseline for the independent, parallel two-session test.
  UPDATE public.business_data SET data=jsonb_set(data,'{invoices}',data->'invoices'||
    '[{"id":"race-a","number":"","status":"Osnutek"},{"id":"race-b","number":"","status":"Osnutek"}]'::jsonb)
    WHERE id='zagorc' RETURNING revision INTO rev;
  PERFORM public.test_assert(rev=1, 'fixture revision for parallel issuance');
END;
$tests$;
COMMIT;
