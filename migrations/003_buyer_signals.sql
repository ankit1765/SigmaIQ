create table if not exists listing_snapshots (
  id text primary key,
  listing_id text not null,
  content jsonb not null,
  created_at timestamptz not null default now()
);

alter table activity_events add column if not exists event_key text;
create unique index if not exists activity_events_buyer_key
  on activity_events(user_id, event_key);
