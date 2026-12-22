# lead-scout-pipeline

Finds local businesses worth a phone call, and shows why. It searches a listing, merges duplicates, reads each site, and scores what it found, with the evidence next to every point. Paid searches stay under a hard budget, and a linter checks the data afterwards.

The hard part isn't finding businesses. It's not calling the wrong ones: the one that asked you to stop, the one you called last week under another listing, or the one with a "gap" that only exists because their site was down when you looked.

It started as the lead search in my own automation system. This is that logic on its own, as a small CLI with no runtime dependencies. **Every business here is invented**, by a generator that's part of the repo.

```
$ lead-scout run --config examples/scout.json --generated 7
3 searches, 63 results: 3 listed twice, 2 closed or too big, 46 left for lack of room, 12 checked

Call (6)
 60  Plinuxpli Dental, Eastmoor Quay  +44 116 496 0905
       +20  206 reviews
       +10  open 7 days, 84 hours a week
       +15  no online booking or messaging link on the site
       +15  "We are hiring a receptionist, part-time."
 ...
Later (6)
 45  Zeloskdri Homeware, Eastmoor Quay  no phone
       +20  183 reviews
       +10  open 7 days, 84 hours a week
       +15  no chat or messaging link on the site
 ...
 15  Oskoskwev Dental, Port Zelvim  +1 202-555-0124  hello@oskoskwev-374015.example
       +20  322 reviews
       +10  open 7 days, 84 hours a week
       -15  books through bookings.example

Budget: $0.15 of $1.00 used
```

## How it works

```mermaid
flowchart LR
    B[(Ledger)] --> R{Fits the<br/>budget?}
    R -->|no| X[Stop, exit 4,<br/>nothing searched]
    R -->|yes, booked first| S[Search]
    S --> D[Group by phone,<br/>site and id]
    K[(Known leads,<br/>do not contact)] --> D
    D --> P[Pick the best<br/>listings]
    P --> F[Read the site<br/>up to 3 pages]
    F --> C[Score with<br/>evidence]
    C --> L[(Leads)]
    L --> Q[Linter]
```

| Signal | Points | Why |
|---|---|---|
| 50+ reviews | +20 | Enough customers for a missed one to matter |
| No online booking or messaging (for a shop: no chat or messaging) | +15 | A gap you can name in the first sentence of the call |
| Job ad for the front desk | +15 | They're about to pay for that work. The ad has to name the role: a "join our team" link is on every site |
| Open 7 days, 70+ hours | +10 | Someone has to answer all that time. Not for hotels and restaurants, where it's normal |
| No form, email or booking on the site | +10 | The phone is the only way in |
| No website | +5 | A lucky find, not a reason to call ([ADR 001](docs/adr/001-no-website-is-worth-five-points.md)) |
| Already books through a platform | −15 | They've solved it, and pay for it ([ADR 002](docs/adr/002-an-existing-platform-is-a-minus.md)) |

From 30 points, and with a phone number, a lead goes under *Call*. Everything else waits under *Later*. The weights are a starting point based on judgment, not on measured results. Change them in the config.

The score is a pure function in [`src/score.ts`](src/score.ts), and a stored lead keeps its signals, so any score can be checked later. No language model is involved. The original uses one to read the pages; this version does it with rules, so the same page always gives the same answer.

## Failure modes

| What happens | What it does |
|---|---|
| The run could pass the budget | Refused whole, exit `4`, before the first search ([ADR 004](docs/adr/004-the-budget-is-booked-before-the-search.md)) |
| Crash in the middle of a run | The money is already in the ledger. The lock file stays until you delete it |
| Ledger or leads file damaged | Stops before spending anything. Unknown spend isn't zero, and lost leads would come back as new |
| One search fails | The others go on, the report names it, exit `2`. No retry: it may have been billed |
| A site is down, blocked, slow, or empty without JavaScript | Marked "not read" with the reason, and gives no signal in either direction ([ADR 003](docs/adr/003-not-read-is-not-no.md)) |
| Same business, new listing | Grouped by phone, site and id, also through a third record |
| Someone on the do-not-contact list turns up under another listing | The whole group is dropped, even if the listed branch is closed ([ADR 005](docs/adr/005-do-not-contact-covers-the-whole-group.md)) |
| A do-not-contact phone without its country code | The config is refused, because that entry would never match |
| A listing links to a private address, directly or by redirect | Not requested |
| The site reader breaks and "no booking" fires everywhere | The linter says so before anyone is called ([ADR 007](docs/adr/007-a-signal-that-always-fires-is-a-bug.md)) |

Not covered: a domain that changes its address between the check and the request can still reach a private network. If that matters, run it where there's nothing to reach.

## Use

```bash
npm install
node src/cli.ts run  --config examples/scout.json --generated 7   # invented businesses, free, offline
node src/cli.ts lint --config examples/scout.json --generated 7
```

For a real search, copy the example config and set `PLACES_API_KEY` for Google's Places API. `--dry-run` shows the searches and their cost first.

| Key | Default | |
|---|---|---|
| `areas`, `sectors` | required | Every pair is one search. A sector's `kind` is `service`, `shop` or `hospitality` |
| `dialCodes` | required | Calling code per country |
| `budget` | required | `capUsd` in total (it doesn't reset), and `searchUsd`, what one search costs on your price list |
| `searchesPerRun`, `checkPerRun` | 4, 20 | Each run continues where the last one stopped |
| `callLine`, `maxReviews` | 30, 2000 | |
| `weights` | the table above | |
| `bookingHosts` | `[]` | Booking platforms in your market |
| `sharedHosts` | five big ones | Hosts where many businesses have a page |
| `doNotContact` | empty | `phones`, `hosts`, `ids` |
| `dataDir` | `data` | Leads, ledger and lock. Ignored by git here |

| Exit | Meaning |
|---|---|
| 0 | Done |
| 1 | Wrong use, or no API key |
| 2 | Something failed: a search, the config or a file |
| 3 | The linter found problems |
| 4 | Over budget |

**Before a real run:** read Google's terms on storing Places data, which limit what you may keep besides the place id. A sole trader's phone number is personal data in many countries, so check the rules on cold calls and keep the do-not-contact list up to date. The site reader follows `robots.txt`, opens at most three pages per site, and says who it is.

Node ≥ 22.18 runs the TypeScript directly, so there's no build step.

## Tests

```
npm test   # 70 tests
```

- **Unit tests** name the mistake behind each rule, for example *"a closed branch on the do-not-contact list still blocks the open one"*.
- **The generator knows the truth.** It decides what each business has, builds the site from that, and the reader has to find exactly that: 530 sites, of which 393 can be read and the rest must be refused. They're simple pages, so this proves the logic, not that the rules understand every real site.
- **A property test** shuffles 200 result lists and checks that the order never changes who is kept.
- **The linter runs on what the pipeline writes**, for 25 seeds, so the two can't drift apart.
- **One test reads the whole repo** and fails on any phone, site, email or place id that isn't from a reserved range ([ADR 006](docs/adr/006-the-repo-only-knows-invented-businesses.md)).

To check that the tests guard real behaviour, I removed or changed 41 rules one at a time and confirmed tests fail each time. Three weren't caught at first, and got tests.

**Not tested:** the Google client has only run against made-up answers, never against the real API.

## Non-goals

Writing or sending messages, calling anyone, a CRM, sites in other languages (the reader's patterns are English), and running a browser for sites that need one.

## How this was built

I designed the original and run it in my own system. This repo is a clean-room rewrite as a standalone tool, with invented businesses. I used Claude Code as a pair programmer for the port. The rules come from mistakes in real use, such as the 15 points for having no website, or the "join our team" link that counted as a job ad.

## License

MIT
