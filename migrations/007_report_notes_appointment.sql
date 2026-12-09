-- Chat notes belong to one appointment's report. Older rows without an appointment are no longer shown.
alter table buyer_report_notes add column if not exists appointment_id text;
create index if not exists buyer_report_notes_appointment_idx on buyer_report_notes (appointment_id);
