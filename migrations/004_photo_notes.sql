create table if not exists listing_photo_notes (
  photo_id text primary key,
  listing_id text not null,
  photo_index integer not null,
  source_url text not null,
  area text not null default '',
  description text not null,
  confirmed jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
