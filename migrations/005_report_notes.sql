create table if not exists buyer_report_notes (
  id text primary key,
  user_id text not null,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists buyer_report_notes_user_idx on buyer_report_notes (user_id, created_at);
