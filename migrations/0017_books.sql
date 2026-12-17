create table if not exists house_budgets (
  month text primary key,
  cents bigint not null,
  note text
);
