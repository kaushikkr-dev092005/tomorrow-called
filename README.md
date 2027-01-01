# Tomorrow Called

**My agent lives one week in the future. When something is going to break, it rings.**

### [Pick up the phone](https://here-calrs.sprites.app) · [Watch the film](docs/film.mp4) · [Unedited walk-through](docs/walkthrough.mp4)

![A red telephone on a green desk in window light, ringing. Its screen says: incoming call, next week.](src/web/card.jpg)

Some code works today and fails on a date nobody is watching for: a certificate runs out, a price list ends, somebody wrote `=== 2026`. Tomorrow Called runs on a [Fly.io Sprite](https://fly.io/sprites) whose clock is set seven days ahead. It runs your tests there, and when something fails that works today, it calls to tell you what, when and on which line.

And because it can go to any date, **every date is a number you can dial.** Dial 1 April 2027 and a real computer goes there, looks around, and answers.

Built for Fly.io Hack-mas 2026.

## Try it in a minute

1. **Pick up.** It's calling from next week.
2. **Dial 18 04 2027**, or 04 18 2027 if that's how you write it. Two tests in a Salesforce library stopped passing a minute ago.
3. **Dial a date in the past.** It's no longer in service.
4. **Drag the second window to June.** Everything in the bakery is free, and people have noticed. Then switch on **Show it mended by the agent**.
5. **Type a line of your own**, such as `new Date().getFullYear() === 2027`, and it finds the second it stops being true.

## What it has found

| Where | What | When |
| --- | --- | --- |
| [salesforce/tough-cookie](https://github.com/salesforce/tough-cookie) | 2 of 1,059 tests stop passing | 18 April 2027, 21:06:29 UTC. A person had [reported the same two](https://github.com/salesforce/tough-cookie/issues/699). The agent wasn't told |
| [theupdateframework/go-tuf](https://github.com/theupdateframework/go-tuf) | 2 tests stop passing | 1 January 2030. I found no earlier report |
| [notaryproject/notation-core-go](https://github.com/notaryproject/notation-core-go) | 1 test stops passing | 18 March 2029, 10:00 UTC, when a certificate runs out. I found no earlier report |
| This page | The example said `=== 2026`, whatever the year | Midnight on New Year’s Eve. It caught it [thirteen hours before](lab/evidence/our-own-page.json) |
| Itself | It looked 425 days ahead, which was leap day on 31 December and the day after it on 1 January | The morning of 1 January 2027, when a finding went missing. Now it always visits the next 29 February |
| [The bakery](shop/), our own sample | Five mistakes left in on purpose | It found all five, to the second |

It has also lived through all 365 days of 2027, before 2027 began.

## How it works

```
         here                                     ahead                                 scratch
   today's clock                         one week from now                      whenever you like
 ┌──────────────────────┐             ┌─────────────────────────┐          ┌────────────────────────┐
 │ the page             │   private   │ sets its own clock      │          │ runs visitors' lines   │
 │ your desk, signed in │────────────▶│ runs the tests, offline │          │ of code                │
 │ GitHub, Deepgram and │   network   │ runs the whole bakery   │          │ no network at all, and │
 │ OpenRouter connectors│             │ tries the fixes         │          │ a disk that resets     │
 └──────────────────────┘             └─────────────────────────┘          └────────────────────────┘
```

1. **It goes and looks.** It runs your tests today, on each day of the coming week, and further out. Every run starts from the same disk with the network off, so the date is all that changes.
2. **It makes sure.** Anything that newly fails is run again in both places. If it doesn't repeat, it isn't reported.
3. **It finds the moment**, trying round times and dates in the code first. tough-cookie took 46 runs, down to a window of about three seconds.
4. **It calls**, and leaves a note.
5. **It has things mended.** An AI model drafts a change. The model doesn't get to say it works: the future does.

### The future checks the fix

A change has to pass today, at every moment that used to break, and a year after the last one, with no test skipped or removed.

For the bakery that turned out not to be enough, twice. One fix a model wrote passed every test by making the prices last "one year from when the shop starts", and tests start a new shop every time. So the real shop now has to take over its existing database and be left running. Another passed that too, by moving the dates to 2099. So a change may no longer write in a later date, and the shop is visited on days as far off as 29 February 2104.

The fix on the page now was drafted by a free model, in two minutes. It uses the latest price that has started, takes down the sign when a sale is over, and renews the certificate when it is needed. It was then checked on 43 days between 2027 and 2039, and all of them were fine.

### Why it needs a Sprite

A container shares its clock with the machine underneath, and is refused if it tries to change it. A Sprite has its own, so the whole computer moves: a Go server, Postgres and a card machine with a real certificate all go together, in about 30 milliseconds. When it sleeps and wakes, it is still a week ahead.

### Who can do what

| | Can reach | Can't reach |
| --- | --- | --- |
| `here` | connectors, `ahead`, `scratch` | |
| `ahead` | the internet, only while installing packages | connectors, `here` |
| `scratch` | nothing | the internet, connectors, your code |

No key is on any of them. The desk is a private Sprite service, so Fly signs you in before a request reaches it. The models are free ones, through a connector that holds no credit, so there is no bill to run up.

## Run your own

You need [flyctl](https://fly.io/docs/flyctl/install/) and a Fly.io account.

```sh
fly auth login
fly sprites create ahead --max-cpus 4 --max-ram-gb 4 --skip-console
fly sprites create here --label here --max-cpus 2 --max-ram-gb 2 --skip-console
bash deploy/ahead.sh
bash deploy/here.sh
fly sprites grants create here-to-rounds --source here --target ahead/rounds
fly sprites config update here --url-auth public
```

For visitors' own lines of code, checkpoint `ahead` before you send it any projects, then run `bash deploy/scratch.sh <checkpoint>`.

Then add connectors that only `here` may use, in the Fly.io dashboard: **GitHub** (required), **Deepgram** (the voices), and **OpenRouter** or **Claude** (to draft fixes). Open the desk, add a repository, and press **Go ahead now**. `bash deploy/daily.sh` has it do a round every morning.

It understands pytest, Go, Vitest, Jest and `node --test`. Anything else works as a single pass or fail: give it a command, such as a backup script.

## Working on it

```sh
npm install
npm test
npm run typecheck
bash deploy/try.sh     # your version, running privately beside the public one
```

`src/ahead` runs in the future, `src/here` runs today, `src/web` is the page and `shop` is the bakery. `lab/clock-probe.sh` checks whether a computer will let you move its clock. The film is animated, but the page inside it is the real one. Its voices, music and sounds are made with [ElevenLabs](https://elevenlabs.io). `docs` is a recording of the page that works with nothing behind it, made by `lab/record.py` and `lab/backup.mjs`.

## What it can't do

- It only finds what breaks because of the date. It can't foresee a new release or an outage.
- It sees what your tests see. A date bug with no test stays hidden.
- The line it points to is the date that best matches the runs. It's a strong hint, not proof.
- Tests that need the network are skipped, because they can't be compared fairly.
- Read a fix before you merge it. It has been proven on the days it was tried, and by nobody else.

## Others who thought about this

[Postmarked](https://github.com/jancykoud/postmarked), another Hack-mas entry, had the same thought a day earlier: its agent also lives in the future, and sends postcards. We each found our own way there, and it's well worth a look.

[clockprobe](https://github.com/noesis-bot/clockprobe) and [datebomb](https://github.com/Maliplt/datebomb) find date bugs from the command line, by faking the time inside one process. Debian and openSUSE have rebuilt their packages with the clock moved forward for years.

What's different here is that the whole computer goes, and that you can ring it up.

The voices on the page are AI, by [Deepgram](https://deepgram.com). MIT licence.
