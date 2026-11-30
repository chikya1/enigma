-- Enigma owner settings (payments on/off + price). Safe to run more than once.
create table if not exists enigma_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table enigma_settings enable row level security;
revoke all on enigma_settings from anon, authenticated;
insert into enigma_settings (key, value)
values ('payments', '{"enabled": true, "price_paise": 1000}'::jsonb)
on conflict (key) do nothing;
