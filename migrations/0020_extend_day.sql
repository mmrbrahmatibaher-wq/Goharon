-- One house extension: open sales gain 24 hours; ended sales with no buyer
-- reopen for 24 hours from now. Sold lots stay sold.
alter table lots disable trigger lots_guard;

update lots
   set ends_at = ends_at + interval '24 hours'
 where archived_at is null
   and status = 'published'
   and relisted_to is null
   and finalized_at is null
   and ends_at > now();

update lots
   set ends_at = now() + interval '24 hours',
       finalized_at = null,
       outcome = null,
       extend_count = coalesce(extend_count, 0) + 1
 where archived_at is null
   and status = 'published'
   and relisted_to is null
   and not exists (select 1 from sale_results s where s.lot_id = lots.id)
   and (ends_at <= now() or finalized_at is not null);

alter table lots enable trigger lots_guard;
