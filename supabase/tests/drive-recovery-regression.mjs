import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const migrations=new URL('../migrations/',import.meta.url);
const read=name=>readFileSync(new URL(name,migrations),'utf8');

export function recoveryFixture(){
 const base=read('20261202194445_incremental_drive_backup.sql');
 // Never install the real cron or vault bootstrap in a test. Keep only the SQL DDL.
 const cutoff=base.indexOf('select vault.create_secret(');
 assert.ok(cutoff>0,'Expected explicit boundary before the scheduler');
 const ddl=base.slice(0,cutoff);
 assert.ok(!/https?:\/\/|cron\.schedule|net\.http/i.test(ddl),'No external actions in fixture DDL');
 return [
  `begin;
  do \$\$begin if current_database() <> 'zagorc_drive_regression' then raise exception 'Disposable database required'; end if; end\$\$;
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage; create schema vault;
  create function auth.uid() returns uuid language sql as \$\$select null::uuid\$\$;
  create table vault.decrypted_secrets(name text,decrypted_secret text);
  create table public.app_users(user_id uuid);
  create table public.business_data(id text primary key,data jsonb,revision bigint);
  create table public.zagorc_drive_connection(id text primary key);
  create table storage.objects(bucket_id text,name text,version text,updated_at timestamptz,archived_at timestamptz,is_delete_marker boolean,metadata jsonb);
  alter table storage.objects enable row level security;
  grant select on public.business_data to service_role;
  grant select,update on public.zagorc_drive_connection to service_role;
  `,ddl,...[
   '20261202194720_drive_backup_snapshot_permissions.sql',
   '20261202194824_drive_backup_version_permissions.sql',
   '20261202201000_drive_backup_update_objects_in_place.sql',
   '20261202202500_use_exact_printed_documents_in_drive_backup.sql',
   '20261203193657_drive_backup_allow_drive_id_replacement.sql',
   '20261203204832_drive_backup_incremental_updates.sql',
   '20261203205054_drive_backup_version_update_permission.sql',
   '20261204091534_drive_retain_after_removal.sql',
   '20261204104642_drive_recovery_metadata.sql',
   '20261204132854_drive_recovery_readable_checkpoints.sql',
   '20261208104157_drive_readable_checkpoint_bootstrap.sql',
   '20261220221000_drive_restore_trial.sql',
  ].map(read),readFileSync(new URL('./drive-recovery-regression.sql',import.meta.url),'utf8'),'rollback;'
 ].join('\n');
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const url=new URL(process.argv[2]??'postgresql://127.0.0.1:5432/zagorc_drive_regression');
 assert.ok(['postgres:','postgresql:'].includes(url.protocol));
 assert.ok(['127.0.0.1','[::1]'].includes(url.hostname),'test must run on loopback');
 assert.equal(url.pathname,'/zagorc_drive_regression');
 assert.equal(url.search,'');assert.equal(url.hash,'');
 const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('PG')));
 env.PGOPTIONS='-c statement_timeout=15000 -c lock_timeout=1000';
 if(process.env.PGPASSWORD)env.PGPASSWORD=process.env.PGPASSWORD;
 const result=spawnSync('psql',['-X','-w','-qAt','-v','ON_ERROR_STOP=1','-d',url.href],{input:recoveryFixture(),encoding:'utf8',env,timeout:25000});
 if(result.error)throw result.error;
 assert.equal(result.status,0,result.stderr);
 console.log(result.stdout.trim());
}
