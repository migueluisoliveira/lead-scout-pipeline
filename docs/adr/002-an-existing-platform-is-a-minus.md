# 002. An existing booking platform is a minus

**Status:** accepted

## Context
A site that sends its bookings to an outside platform has no booking form of its own. A simple check reads that as "no online booking" and adds points, when the business has in fact already solved the problem and pays for it.

## Decision
- A link to a host in `bookingHosts`, or a site hosted on one, is worth −15.
- It also switches off "no booking", so the same fact can't count both ways.
- Hosts are compared as domains: `eu.bookings.example` counts, `notbookings.example` doesn't.

## Consequences
The list has to be filled in for your market. A platform that isn't on it usually shows up as an ordinary booking link, which is worth 0.
