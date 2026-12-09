-- Removes two stray test searches (land searches, one with a $300,000 maximum) from Ankit's history.
-- They made the latest price range contradict his usual one. Matches nothing on any other database.
delete from activity_events
where user_id = 'ankit'
  and event_type = 'search'
  and payload->'filters'->>'type' = 'land'
  and created_at >= '2026-12-09T06:13:00Z'
  and created_at <  '2026-12-09T06:15:00Z';
