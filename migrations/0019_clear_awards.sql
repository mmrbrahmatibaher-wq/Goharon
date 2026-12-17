-- No one holds a win, and no piece sits on a watchlist.
-- Sale rows are normally permanent; this pass is the one allowed clearing.
alter table sale_results disable trigger sales_guard;
alter table lots disable trigger lots_guard;
delete from sale_delivery;
delete from sandbox_payments;
delete from sale_results;
delete from watchlist;
update lots
   set outcome = 'unsold',
       award_voided = true,
       high_bidder_id = null
 where outcome = 'sold';
alter table lots enable trigger lots_guard;
alter table sale_results enable trigger sales_guard;