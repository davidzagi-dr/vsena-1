select cron.schedule('zagorc-poslovna-obvestila','*/5 * * * *',$job$
 select net.http_post(
 url:='https://hxvwahlwcyztwzomfupy.supabase.co/functions/v1/poslovna-obvestila',
 headers:=jsonb_build_object('Content-Type','application/json','X-Zagorc-Push',
   (select decrypted_secret from vault.decrypted_secrets where name='zagorc_push_scheduler')),
 body:='{"action":"tick"}'::jsonb,timeout_milliseconds:=45000
 ) where exists(select from public.zagorc_push_devices where active);
$job$);