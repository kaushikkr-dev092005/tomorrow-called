# Tomorrow Called

**My agent lives one week in the future. When something breaks there, I still have a week to fix it.**

Some code works today and fails on a date nobody is watching for: a test certificate expires, a cookie in a fixture runs out, someone wrote `=== 2026`. Tomorrow Called runs on a [Fly.io Sprite](https://fly.io/sprites) whose clock is set seven days ahead. It runs your tests there, and when one fails that passes today, it leaves you a message saying what breaks, when, and on which line.

**[Try it](https://here-calrs.sprites.app).** Pick a date, and a real computer goes there. Built for Hack-mas 2026.

## Did it work?

I gave it [salesforce/tough-cookie](https://github.com/salesforce/tough-cookie), 1,059 passing tests and no hints. In 39 seconds it said:

> 2 tests in tough-cookie stop passing on 18 April 2027 at 21:06 UTC. It looks like the date in parser.ts, line 419.

A person had [reported the same two tests and the same moment](https://github.com/salesforce/tough-cookie/issues/699) a week earlier. The agent was not told.

## How it works

```
        here                                   ahead
  today's clock                         one week from now
  ┌───────────────────────┐             ┌─────────────────────────┐
  │ public page           │   private   │ sets its own clock      │
  │ your desk (signed in) │────────────▶│ runs the tests, offline │
  │ GitHub, Claude,       │   network   │ finds the moment        │
  │ Deepgram connectors   │             │ tries the fix           │
  └───────────────────────┘             └─────────────────────────┘
```

1. **`here`** fetches the code through the GitHub connector and sends it across.
2. **`ahead`** runs the tests today, then on each day of the coming week, then further out. Each run starts from the same disk and has no network, so the date is the only thing that changes.
3. Anything that newly fails is run again in both places. If it doesn't repeat, it isn't reported.
4. It searches for the exact moment, trying round times and dates in the code first. tough-cookie took 42 runs, down to a window of 3.3 seconds.
5. Claude can draft a fix. The fix must pass today, at the moment it used to break, and a year later, or it is thrown away. You decide whether to open the pull request.

### Why it needs a Sprite

A container shares its clock with the machine underneath and is refused if it tries to change it. A Sprite has its own kernel, so the whole computer moves, including static Go programs that tools like libfaketime can't reach. When the Sprite sleeps and wakes, it is still a week ahead.

### Who can do what

| | Can reach | Can't reach |
| --- | --- | --- |
| `here` | connectors, `ahead`, `scratch` | |
| `ahead`, runs your tests | the internet, only while installing packages | connectors, `here` |
| `scratch`, runs visitors' lines of code | nothing | the internet, connectors, your code |

No key is ever on any of the three. The desk is a private Sprite service, so Fly signs you in before a request reaches it.

## Run your own

You need [flyctl](https://fly.io/docs/flyctl/install/) and a Fly.io account.

```sh
fly auth login
fly sprites create ahead --max-cpus 4 --max-ram-gb 4 --skip-console
fly sprites create here --max-cpus 2 --max-ram-gb 2 --skip-console
bash deploy/ahead.sh
bash deploy/here.sh
fly sprites grants create here-to-rounds --source here --target ahead/rounds
fly sprites config update here --url-auth public
```

Then, in the Fly.io dashboard, add connectors that only `here` may use: **GitHub** (required), **Claude** or an Anthropic key (drafts fixes) and **Deepgram** (voice). Open the desk, add a repository, and press **Go ahead now**. `bash deploy/daily.sh` makes it do a round every morning.

It understands pytest, Go, Vitest, Jest and `node --test`. Anything else works as a single pass or fail: give it a command, such as a backup script.

## Working on it

```sh
npm install
npm test
npm run typecheck
node lab/mock-ahead.mjs    # a pretend traveller, for working on the page
```

`src/ahead` runs in the future, `src/here` runs today, `src/web` is the page. `lab/clock-probe.sh` checks whether a computer will let you move its clock.

## What it can't do

- It only finds what breaks because of the date. It can't foresee a new release or an outage.
- It sees what your tests see. A date bug with no test stays hidden.
- The line it points to is the date that best matches the runs. It is a strong hint, not proof.
- Tests that need the network are skipped, because they can't be compared fairly.

## Others who thought about this

[clockprobe](https://github.com/noesis-bot/clockprobe) and [datebomb](https://github.com/Maliplt/datebomb) find date bugs from the command line by faking the time inside one process. Debian and openSUSE have rebuilt their packages with the clock moved forward for years. What's new here is an agent that lives there, on a computer that really is ahead, and calls you.
