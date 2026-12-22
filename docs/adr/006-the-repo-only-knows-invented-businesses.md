# 006. The repo only knows invented businesses

**Status:** accepted

## Context
The original runs on real businesses, with their phones, inboxes and notes. None of that belongs in a public repo, and test data is where it usually slips in. The common guard is a list of forbidden names, but in a public repo that list is itself the leak.

## Decision
- All data comes from a seeded generator: invented names and towns, phones from the ranges set aside for fiction, and sites on `.example`, which can't be registered.
- A test reads every file and lists what is *allowed*: those phone ranges, `.example`, and a few public platforms. Anything else fails the build.
- Generated leads are stored in their own folder, never next to real ones.

## Consequences
The test can't recognise a real business name on its own. Names were compared with the private data once, outside this repo, before publishing.
