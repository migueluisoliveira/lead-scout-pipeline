# 007. A signal that always fires is a bug

**Status:** accepted

## Context
When the site reader breaks, nothing fails. Every site simply has "no booking", every score goes up, and the list looks better than ever. In production, wrong signals like this were found by hand, after the rows were written.

## Decision
The linter counts, per sector, how often each signal from a site fired among the sites that were read. Above 70%, with at least 5 sites, it says to check the reader before calling anyone. Signals from the listing (reviews, hours, no website) aren't counted, because the picks are chosen by them.

## Consequences
In a sector where nearly everyone really has the gap, this is a false alarm that costs one look.
