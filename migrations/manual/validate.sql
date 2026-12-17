-- MANUAL, read-mostly. Lists legacy rows that violate the NOT VALID
-- constraints added in 0005, then validates each constraint. VALIDATE only
-- reads; it fails (changing nothing) if a legacy row still violates the rule.
select id, 'window' as rule from lots where not (ends_at > starts_at)
union all select id, 'money' from lots where not (starting_price > 0 and min_increment > 0)
union all select id, 'media' from lots where image !~ '^/(maison|media|reference|models)/'
union all select id, 'bid-amount' from bids where not (amount > 0);
select lot_id, count(*) as active_sales from sale_results group by lot_id having count(*) > 1;
-- After reviewing/fixing the rows above:
-- alter table lots validate constraint lots_money_chk;
-- alter table lots validate constraint lots_window_chk;
-- alter table lots validate constraint lots_state_chk;
-- alter table lots validate constraint lots_media_chk;
-- alter table bids validate constraint bids_amount_chk;
-- alter table bids validate constraint bids_user_fk;
