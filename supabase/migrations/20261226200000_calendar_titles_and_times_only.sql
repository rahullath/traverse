-- Synced calendar events keep only what an anchor needs: title and time.
-- Plan's suggestions use only those, so saved descriptions and places are cleared.
update public.calendar_events
   set description = null, location = null
 where (description is not null or location is not null)
   and source_id in (select id from public.calendar_sources where type <> 'manual');
