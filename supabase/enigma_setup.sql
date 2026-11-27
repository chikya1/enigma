-- ENIGMA analytics + payments — run this ONCE in Supabase → SQL Editor → New query → Run.
-- Safe to run again later: it only creates things that don't exist yet.
-- Stores NO message text and NO keys. Only anonymous visit/click events and payment records.

create table if not exists enigma_sessions (
  session_id    text primary key,
  visitor_id    text not null,
  started_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  is_returning boolean not null default false,
  country       text,
  device        text,
  referrer      text,
  utm_source    text,
  utm_medium    text,
  utm_campaign  text,
  landing_path  text
);

create table if not exists enigma_events (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  visitor_id  text not null,
  session_id  text not null,
  type        text not null,
  meta        jsonb not null default '{}'::jsonb
);

create table if not exists enigma_payments (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  order_id    text not null unique,
  payment_id  text,
  visitor_id  text,
  session_id  text,
  amount      integer not null,            -- in paise (1000 = Rs 10)
  currency    text not null default 'INR',
  status      text not null default 'created',  -- created | paid
  method      text,                        -- upi / card / netbanking ...
  paid_at     timestamptz
);

create index if not exists enigma_sessions_started_idx on enigma_sessions (started_at);
create index if not exists enigma_sessions_visitor_idx on enigma_sessions (visitor_id);
create index if not exists enigma_events_created_idx   on enigma_events (created_at);
create index if not exists enigma_events_type_idx      on enigma_events (type, created_at);
create index if not exists enigma_payments_created_idx on enigma_payments (created_at);
create index if not exists enigma_payments_paid_idx    on enigma_payments (paid_at) where status = 'paid';

-- The dashboard asks for one summary. p_range: 'today' | '7d' | '30d' | 'all'  (days are Indian time)
create or replace function enigma_stats(p_range text default '7d')
returns jsonb
language sql
stable
as $$
with b as (
  select case p_range
    when 'today' then (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
    when '7d'    then now() - interval '7 days'
    when '30d'   then now() - interval '30 days'
    else '-infinity'::timestamptz
  end as since
),
s as (select x.*, extract(epoch from (x.last_seen_at - x.started_at)) as dur
      from enigma_sessions x, b where x.started_at >= b.since),
e as (select x.* from enigma_events x, b where x.created_at >= b.since),
p as (select x.* from enigma_payments x, b where x.status = 'paid' and x.paid_at >= b.since),
days as (
  select (started_at at time zone 'Asia/Kolkata')::date as d from s
  union select (created_at at time zone 'Asia/Kolkata')::date from e
  union select (paid_at at time zone 'Asia/Kolkata')::date from p
)
select jsonb_build_object(
  'range', p_range,
  'generated_at', now(),
  'visits', jsonb_build_object(
    'page_views',         (select count(*) from e where type = 'page_view'),
    'sessions',           (select count(*) from s),
    'unique_visitors',    (select count(distinct visitor_id) from s),
    'new_visitors',       (select count(distinct visitor_id) from s where not is_returning),
    'returning_visitors', (select count(distinct visitor_id) from s) - (select count(distinct visitor_id) from s where not is_returning),
    'avg_duration_sec',   (select coalesce(round(avg(dur)::numeric, 1), 0) from s),
    'median_duration_sec',(select coalesce(round((percentile_cont(0.5) within group (order by dur))::numeric, 1), 0) from s),
    'engaged_sessions',   (select count(*) from s where dur >= 30),
    'history_views',      (select count(distinct session_id) from e where type = 'history_view')
  ),
  'actions', jsonb_build_object(
    'encrypt_clicks',        (select count(*) from e where type = 'encrypt_click'),
    'encrypt_attempts',      (select count(*) from e where type = 'encrypt_click' and coalesce((meta->>'chars')::int, 0) > 0),
    'encrypt_people',        (select count(distinct visitor_id) from e where type = 'encrypt_click' and coalesce((meta->>'chars')::int, 0) > 0),
    'encrypt_done',          (select count(*) from e where type = 'encrypt_done'),
    'decrypt_clicks',        (select count(*) from e where type = 'decrypt_click'),
    'decrypt_attempts',      (select count(*) from e where type = 'decrypt_click' and coalesce((meta->>'chars')::int, 0) > 0),
    'decrypt_people',        (select count(distinct visitor_id) from e where type = 'decrypt_click' and coalesce((meta->>'chars')::int, 0) > 0),
    'decrypt_done',          (select count(*) from e where type = 'decrypt_done'),
    'key_copies',            (select count(*) from e where type = 'key_copy'),
    'output_copies',         (select count(*) from e where type = 'output_copy'),
    'downloads',             (select count(*) from e where type = 'download'),
    'uploads',               (select count(*) from e where type = 'upload'),
    'avg_chars_encrypted',   (select coalesce(round(avg((meta->>'chars')::int))::int, 0) from e where type = 'encrypt_click' and coalesce((meta->>'chars')::int, 0) > 0),
    'home_clicks',           (select count(*) from e where type = 'home_click')
  ),
  'payments', jsonb_build_object(
    'opened',          (select count(*) from e where type = 'payment_opened'),
    'opened_people',   (select count(distinct visitor_id) from e where type = 'payment_opened'),
    'dismissed',       (select count(*) from e where type = 'payment_dismissed'),
    'failed',          (select count(*) from e where type = 'payment_failed'),
    'successful',      (select count(*) from p),
    'paying_people',   (select count(distinct visitor_id) from p),
    'revenue_paise',   (select coalesce(sum(amount), 0) from p)
  ),
  'downloads_by_kind', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb)
                        from (select coalesce(meta->>'kind', 'other') as k, count(*) as n from e where type = 'download' group by 1) t),
  'uploads_by_kind',   (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb)
                        from (select coalesce(meta->>'kind', 'other') as k, count(*) as n from e where type = 'upload' group by 1) t),
  'payment_methods',   (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb)
                        from (select coalesce(method, 'unknown') as k, count(*) as n from p group by 1) t),
  'countries', (select coalesce(jsonb_agg(jsonb_build_object('name', k, 'sessions', n, 'visitors', v) order by n desc), '[]'::jsonb)
                from (select coalesce(country, 'Unknown') as k, count(*) as n, count(distinct visitor_id) as v from s group by 1 order by 2 desc limit 10) t),
  'devices',   (select coalesce(jsonb_agg(jsonb_build_object('name', k, 'sessions', n, 'visitors', v) order by n desc), '[]'::jsonb)
                from (select coalesce(device, 'Unknown') as k, count(*) as n, count(distinct visitor_id) as v from s group by 1 order by 2 desc) t),
  'referrers', (select coalesce(jsonb_agg(jsonb_build_object('name', k, 'sessions', n, 'visitors', v) order by n desc), '[]'::jsonb)
                from (select coalesce(nullif(referrer, ''), 'Direct / unknown') as k, count(*) as n, count(distinct visitor_id) as v from s group by 1 order by 2 desc limit 10) t),
  'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('name', k, 'sessions', n, 'visitors', v) order by n desc), '[]'::jsonb)
                from (select utm_source || coalesce(' / ' || nullif(utm_medium, ''), '') as k, count(*) as n, count(distinct visitor_id) as v
                      from s where coalesce(utm_source, '') <> '' group by 1 order by 2 desc limit 10) t),
  'by_day', (select coalesce(jsonb_agg(jsonb_build_object(
                'day', d,
                'visitors',  (select count(distinct visitor_id) from s where (started_at at time zone 'Asia/Kolkata')::date = days.d),
                'sessions',  (select count(*) from s where (started_at at time zone 'Asia/Kolkata')::date = days.d),
                'attempts',  (select count(*) from e where type = 'encrypt_click' and coalesce((meta->>'chars')::int, 0) > 0 and (created_at at time zone 'Asia/Kolkata')::date = days.d),
                'opened',    (select count(*) from e where type = 'payment_opened' and (created_at at time zone 'Asia/Kolkata')::date = days.d),
                'paid',      (select count(*) from p where (paid_at at time zone 'Asia/Kolkata')::date = days.d),
                'revenue_paise', (select coalesce(sum(amount), 0) from p where (paid_at at time zone 'Asia/Kolkata')::date = days.d)
              ) order by d), '[]'::jsonb)
            from (select d from days order by d desc limit 90) days),
  'recent_payments', (select coalesce(jsonb_agg(r order by (r->>'at') desc), '[]'::jsonb)
            from (select jsonb_build_object('at', paid_at, 'order', right(order_id, 8), 'amount_paise', amount, 'method', coalesce(method, '-')) as r
                  from p order by paid_at desc limit 15) q)
);
$$;

-- Lock everything down: only the server (service key) can read or write. The public key can do nothing here.
alter table enigma_sessions enable row level security;
alter table enigma_events   enable row level security;
alter table enigma_payments enable row level security;
revoke all on table enigma_sessions, enigma_events, enigma_payments from anon, authenticated;
revoke all on function enigma_stats(text) from public, anon, authenticated;
