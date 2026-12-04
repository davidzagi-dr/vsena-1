-- Store changed source records at successful Drive checkpoints so PDF files
-- are not needed to reconstruct editable measurements, lines, or contacts.
create schema if not exists zagorc_recovery;
revoke all on schema zagorc_recovery from public,anon,authenticated;
create table zagorc_recovery.records (
 kind text not null, record_id text not null, payload jsonb not null,
 valid_from timestamptz not null, valid_until timestamptz,
 primary key(kind,record_id,valid_from)
);
create unique index records_current on zagorc_recovery.records(kind,record_id) where valid_until is null;
create table public.zagorc_drive_pins (
 drive_id text not null, revision_id text not null, retain_until timestamptz not null,
 primary key(drive_id,revision_id)
);
alter table public.zagorc_drive_pins enable row level security;
revoke all on public.zagorc_drive_pins from public,anon,authenticated;
grant select,insert,update,delete on public.zagorc_drive_pins to service_role;
