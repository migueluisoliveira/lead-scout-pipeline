# 003. "Not read" is not "no"

**Status:** accepted

## Context
Most signals are about something missing: no booking, no chat, no form. A site that is down, blocked or drawn by JavaScript is missing all of them, so it would score best of all.

## Decision
- A site is either read or not. If the home page or one of the chosen extra pages fails, all of it counts as not read, because the answer may be on that page.
- A site that wasn't read gives no signal in either direction. The lead keeps its other points and shows the reason, for example *site not read: HTTP 503*.
- A home page with almost no text counts as not read.

## Consequences
Some good leads score lower than they should. That is the cheap mistake: the other one is calling someone about a gap they don't have.
