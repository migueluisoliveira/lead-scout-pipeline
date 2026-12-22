# 004. The budget is booked before the search

**Status:** accepted

## Context
Adding up costs after each call has two holes. A crash between the call and the note hides the spend, and the run that passes the cap is only noticed once it has passed it.

## Decision
- The cost of the whole run is written to the ledger before the first request. If it doesn't fit, nothing is searched.
- Nothing is given back when a search fails, and no search is retried: a request that timed out may still have been billed.
- The cap is a total. It doesn't reset each month, so raising it is a decision someone makes.
- An unreadable ledger stops the run. Unknown spend isn't zero.
- A lock file keeps two runs from seeing the same budget left.

## Consequences
The ledger is an upper estimate from the price in your config, not the invoice. After a crash, the lock file has to be deleted by hand.
