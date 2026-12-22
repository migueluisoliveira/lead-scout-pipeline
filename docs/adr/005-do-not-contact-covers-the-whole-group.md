# 005. Do not contact covers the whole group

**Status:** accepted

## Context
Someone asks not to be called again. Their phone goes on a list. A month later the search finds the same business under a new place id, with another number, and it's called again.

## Decision
- Records that share a phone, a site or an id are one business, also when only a third record links them.
- If any of them is on the list, all of them are dropped. That includes listings that are closed or too big, which is why this check runs before those filters.
- A phone on the list must have its country code. Without it the number would never match, so the config is refused.
- A host that many businesses share, like a social network, never links two of them.

## Consequences
Two businesses that share a switchboard are treated as one, and one of them is never found. Missing a lead is better than calling someone who said no.
