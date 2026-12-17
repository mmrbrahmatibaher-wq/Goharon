# Challenge 4 — the 11 criteria (QA REPORT-fa §2) after this delivery

L, S, O and A are the integration suites, run against real PostgreSQL 17 (`evidence/final/vitest-postgres.log`: 45/45). E is the browser smoke test (`evidence/final/e2e/smoke-output.txt`: 35/35).

| # | Criterion | QA verdict | Now | Evidence |
|---|---|---|---|---|
| 1 | Only an admin creates auctions | PASS | PASS | S "C1/SEC-14": a member's `createLot` throws and the lot count is unchanged. No admin without explicit bootstrap. |
| 2 | Product, start price, increment, start and end | PASS with defects | PASS | L "AUC-04/AUC-05/AUC-08/DB-05": no past window, one shared cap, bigint, a clean error. |
| 3 | Placing a bid | PASS | PASS | L concurrency tests. E "member can bid". |
| 4 | A bid must beat the highest | PASS | PASS | Atomic `>= current + increment`. L "AUC-09" (the leader cannot raise against themselves). E min/step. |
| 5 | Every valid bid is stored | FAIL (lifecycle) | PASS | Bids are append-only (DB trigger). L "C3/AUC-02" (extend never deletes) and "C3/AUC-03" (archive is soft). O "DB-02". |
| 6 | Bid history | PARTIAL | PASS | L "AUC-12" (stable pseudonyms, paging) and "AUC-06" (`bid_seq` order equals amount order). |
| 7 | Countdown | PASS with defects | PASS | L "AUC-11". U server time. E "clock skew +1 day". |
| 8 | Winner decided at the end | FAIL (integrity) | PASS | L "C3/AUC-01" (a sold lot cannot reopen) and "20 simultaneous finalizers → one sale, one winner letter". Partial unique index. |
| 9 | A user's past auctions | PARTIAL | PASS | L "C3/AUC-03": after archiving, `getAccount` still contains the lot. History is never deleted. |
| 10 | Invalid data never enters the DB | PARTIAL | PASS | L "DB-01" (direct writes rejected by CHECK). S "SEC-09/SEC-17" (media). All 13 constraints validated on the legacy copy. |
| 11 | Atomicity and races | PASS | PASS | L: 20 identical bids → 1 accepted. 20 ladder bids are ordered. O "DB-03" (rollback and fault injection). AUC-10 idempotent retries. |

Proxy or max bidding is not part of the product (AUC-15, N/A). Each bid is the public amount, so the user's intent and the public history are the same.
