/** What the agent does all day: send code ahead, listen, leave messages, and mend things. */
import { createHash } from 'node:crypto';
import * as ahead from './ahead.ts';
import * as github from './github.ts';
import { draft, evaluate, fingerprint, type Trial, type Fix } from './mechanic.ts';
import { keyOf, titleOf, type Incoming, type Message, type Store, type Watched } from './store.ts';
import { bakery, calling } from './talk.ts';
import { canSpeak, say } from './voice.ts';
import { group, when, write } from './words.ts';
import type { RoundEvent, Finding } from '../types.ts';

/** The bakery in this repository. It is the one shop people can look at through the window. */
const isBakery = (w: Watched) => w.folder === 'shop' && w.name.endsWith('/tomorrow-called');

/** One change mends a whole project, so it also answers for a problem that went away and came back, if it was tried at that very moment. */
export const provenAt = (fix: { checks: { at: number; failed: number }[] }, moment: number) => fix.checks.some((c) => Math.abs(c.at - moment) < 60_000 && c.failed === 0);

export function canReuse(previous: Message | undefined, sha: string, findings: Finding[]) {
  const fix = previous?.fix;
  return !!fix && !!sha && previous.sha === sha && fix.verifiedSha === sha
    && fix.checks.every(c => c.baseline && c.regressions === 0)
    && findings.length > 0 && findings.every(f => fix.checks.some(c => c.at === f.moment.before));
}

export class Agent {
  store: Store;
  constructor(store: Store) { this.store = store; }

  /** `code` stands in for what GitHub has, to try something before it is published. */
  async round(w: Watched, watch?: (e: RoundEvent) => void, code?: { sha: string; archive: ReadableStream<Uint8Array> }): Promise<Message[]> {
    const repo = code ? { name: w.name, sha: code.sha } : await github.getRepo(w.name), key = keyOf({ ...w, name: repo.name }), slug = ahead.slugOf(repo.name, w.folder);
    watch?.({ type: 'step', text: `Sending ${key} ahead` });
    await ahead.send(slug, repo.sha, code?.archive ?? await github.archive(repo as github.Repo));
    const report = await ahead.round({ slug, repo: key, sha: repo.sha, trips: w.trips, ...(w.folder ? { folder: w.folder } : {}), ...(w.command ? { command: w.command } : {}) }, watch);
    this.store.addRound(report);

    const previous = this.store.messages().find(m => m.repo === key && m.fix);
    const verified = await this.#refresh(w, slug, report.sha, report.findings, previous, watch);
    const messages = group(report.findings).map((findings): Message => {
      const id = createHash('sha256').update([key, ...findings.map((f) => f.test.id).sort()].join('\n')).digest('hex').slice(0, 12);
      return {
        id, repo: key, project: titleOf(w), sha: repo.sha, calledAt: report.trueNow, calledFrom: report.aheadAt, breaksAt: when(findings[0]!), findings,
        text: write(titleOf(w), findings, report.trueNow), ...(verified ? { fix: verified } : {}),
      };
    });
    for (const m of messages) this.store.save(m);
    this.store.keepOnly(key, messages.map((m) => m.id));
    await this.prepareCall();
    return messages;
  }

  /** A matching file is only permission to retry the patch. A changed dependency
   * can invalidate old results even when the edited files have not changed. */
  async #refresh(w: Watched, slug: string, sha: string, findings: Finding[], previous?: Message, watch?: (e: RoundEvent) => void): Promise<Fix | undefined> {
    const fix = previous?.fix;
    if (!fix || !findings.length) return;
    if (canReuse(previous, sha, findings)) return fix;
    try {
      if (!await this.#stillFits(slug, w.folder, fix.before)) return;
      watch?.({type: 'step', text: 'Rechecking the previous repair on this revision'});
      const {attempt} = await evaluate({slug, sha, folder: w.folder}, findings, fix.edits, 1, watch, isBakery(w) ? this.#bakeryTrial(watch) : undefined);
      if (attempt.status !== 'verified') return;
      const { pullRequest: _oldUrl, ...prior } = fix;
      return { ...prior, verifiedSha: sha, attempts: [attempt], refused: 0, refusals: [], checks: attempt.checks };
    } catch {
      watch?.({ type: 'step', text: 'Could not verify the previous repair. Its approval has been cleared.' });
      return;
    }
  }


  async #stillFits(slug: string, folder: string | undefined, before: Record<string, string>): Promise<boolean> {
    const files = new Map((await ahead.readFiles(slug, folder, Object.keys(before))).map((f) => [f.path, fingerprint(f.content)]));
    return Object.entries(before).every(([path, print]) => files.get(path) === print);
  }

  /** Works out what to say when it rings, and records it, so nobody has to wait for the first word. */
  async prepareCall(): Promise<void> {
    const now = Date.now(), shown = new Set(this.store.watched().filter((w) => w.shown).map(keyOf));
    const open = this.store.messages().filter((m) => shown.has(m.repo) && m.breaksAt > now).sort((a, b) => a.breaksAt - b.breaksAt);
    const worst = open.find((m) => !m.repo.endsWith('/shop')), free = open.find((m) => m.findings.some((f) => f.test.id.endsWith('TestNothingIsFree')));
    const from = now + 7 * 86_400_000;
    const lines = calling({ from, now, ...(worst ? { worst: { project: worst.project, count: worst.findings.length, at: worst.breaksAt } } : {}), ...(free ? { free: free.breaksAt } : {}) });
    const speak = await canSpeak();
    const incoming: Incoming = { from, lines: await Promise.all(lines.map(async (text) => ({ text, ...(speak ? { file: (await say(this.store.said, 'agent', text)).file } : {}) }))) };
    this.store.setNote('incoming', incoming);
  }

  /** Lives through a whole year before anyone else does. */
  async year(key: string, year: number, watch?: (e: RoundEvent) => void): Promise<void> {
    const w = this.#watched(key), r = this.store.latestRounds().find((x) => x.repo === key);
    if (!r) throw new Error('Do a round first, so the code is there.');
    const from = Date.UTC(year, 0, 1, 12), count = (Date.UTC(year + 1, 0, 1, 12) - from) / 86_400_000, failed: number[] = [];
    for await (const e of ahead.days(ahead.slugOf(w.name, w.folder), from, count)) {
      if (e.type === 'error') throw new Error(e.message);
      if (e.type === 'day') failed.push(e.failed);
      watch?.(e);
    }
    if (failed.length !== count) throw new Error('The year was cut short.');
    this.store.addYear({ repo: r.repo, sha: r.sha, year, passed: r.home.passed, failed, livedAt: Date.now() });
  }

  /** One change for everything that will break in a project, proven on every one of those days. */
  async mend(key: string, watch?: (e: RoundEvent) => void): Promise<void> {
    const w = this.#watched(key), messages = this.store.messages().filter((m) => m.repo === key);
    if (!messages.length) throw new Error('Nothing there needs mending.');
    const sha = messages[0]!.sha;
    if (!sha || messages.some(m => m.sha !== sha)) throw new Error('Run a new round before repairing mixed revisions.');
    const fix = await draft({ sha, slug: ahead.slugOf(w.name, w.folder), ...(w.folder ? { folder: w.folder } : {}) }, messages.flatMap((m) => m.findings), watch, isBakery(w) ? this.#bakeryTrial(watch) : undefined);
    if (this.store.latestRounds().find(r => r.repo === key)?.sha !== sha
      || messages.some(m => this.store.message(m.id)?.calledAt !== m.calledAt)) throw new Error('A new round finished. Check the latest results.');
    for (const m of messages) this.store.save({ ...m, fix });
  }

  /**
   * Tests open a new shop every time, so "a year from when it started" always passes them.
   * The real shop has to take over the books it already has, be left running, and still be
   * right on every one of those days. The next century is there for changes that only make
   * things last longer. Models tried both, and both had passed every test.
   */
  #bakeryTrial(watch?: (e: RoundEvent) => void): Trial {
    return {
      about: 'After the tests there is one more trial. This shop is already open. It will be stopped, started once with your change, on the database it already has, and then left running for many years without being started again. It is looked at on many days, up to the year 2104. Setting anything to a time after the program starts will not be enough, and existing tables will not be created again. Its clock is moved forward in jumps, so anything that sleeps until a date never wakes up: look at the time whenever it matters. What should each part do by itself when its date comes: a price list that has run out, a sale that is over, a certificate that is about to expire?',
      run: async (edits, moments, evidence) => {
        watch?.({ type: 'step', text: 'Opening the mended bakery, and leaving it running' });
        try { await ahead.mendShop(edits); } catch (e) { return `The tests passed, but the real shop did not open with your change on the database it already has:\n${(e as Error).message}`; }
        const wrong: string[] = [], over = Date.UTC(2027, 0, 12);
        // Uneven times, because a visit exactly a year after another only tests the clock's last second.
        const visits = [Date.now(), ...moments.map((t) => t + 7 * 3_600_000 + 1_234_567), Date.UTC(2028, 6, 2, 12), Date.UTC(2029, 7, 14, 7, 31), Date.UTC(2031, 2, 9, 18, 20), Date.UTC(2034, 10, 23, 9, 5), Date.UTC(2101, 4, 6, 15, 45), Date.UTC(2104, 1, 29, 11, 10)];
        for (const at of visits.sort((a, b) => a - b)) {
          const view = await ahead.shop(at, true), said = bakery(view, at).join(' '), day = new Date(at).toISOString().slice(0, 16);
          const products = ('loaves' in view ? view.loaves : undefined)?.length ?? 0, priced = ('loaves' in view ? view.loaves : undefined)?.filter(l => l.cents > 0).length ?? 0;
          const ok = view.error === undefined && products === 6 && priced === products && view.cards.ok && view.orders.ok
            && (view.saleDaysLeft === null || (view.saleDaysLeft >= 0 && at <= over));
          evidence.push({at, observedAt: view.now, products, priced, cards: 'cards' in view && view.cards.ok, orders: 'orders' in view && view.orders.ok, ok});
          if (!/everything works/.test(said)) wrong.push(`On ${day}: ${said}`);
          else if (view.error === undefined && view.saleDaysLeft !== null && at > over) wrong.push(`On ${day}: the board still says the New Year sale ends in ${view.saleDaysLeft} days. It was over in January 2027, so there should be nothing about it (saleDaysLeft should be null).`);
          else if (!ok) wrong.push(`On ${day}: ${priced} of ${products} items have a positive price. Expected six.`);
        }
        return wrong.length ? `The tests passed. But they open a new shop every time. The real one took over its existing database today with your change and was left running, and this is what happened:\n${wrong.slice(0, 8).join('\n')}` : undefined;
      },
    };
  }

  /** Only ever called from the owner's desk, after they have read the change. */
  async openPullRequest(key: string): Promise<string> {
    const w = this.#watched(key), messages = this.store.messages().filter((m) => m.repo === key && m.fix), first = messages[0];
    if (!first?.fix) throw new Error('There is no fix to send yet.');
    if (first.fix.verifiedSha !== first.sha || messages.some(m => m.sha !== first.sha || m.fix?.verifiedSha !== first.sha))
      throw new Error('Recheck this repair on the current revision before proposing it.');
    if (first.fix.pullRequest) return first.fix.pullRequest;
    const repo = await github.getRepo(w.name), fix = first.fix;
    if (repo.sha !== first.sha) throw new Error('The code has changed since this fix was checked. Run a new round first.');
    const day = (t: number) => new Date(t).toISOString().slice(0, 10), minute = (t: number) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');
    const byDate = [...messages].sort((a, b) => a.breaksAt - b.breaksAt), next = day(byDate[0]!.breaksAt);
    const url = await github.openPullRequest(repo, {
      branch: `tomorrow-called/${next}-${first.id.slice(0, 6)}`,
      title: messages.length === 1 ? `Fix tests that stop passing on ${next}` : `Fix ${messages.length} things that break on a date, starting on ${next}`,
      edits: fix.edits.map((e) => ({ path: w.folder ? `${w.folder}/${e.path}` : e.path, content: e.content })),
      body: [
        fix.summary,
        ['| Breaks | Why | Change |', '| --- | --- | --- |', ...byDate.flatMap((m) => m.findings.map((f) => { const c = fix.changes.find((x) => f.test.id.includes(x.test) || x.test.includes(f.test.id)); return `| ${minute(m.breaksAt)} UTC | ${c?.cause ?? f.test.id} | ${c?.change ?? ''} |`; }))].join('\n'),
        '**Checked on a computer whose clock was really moved to each time:**',
        ['| Time (UTC) | Passed | Failed |', '| --- | --- | --- |', ...fix.checks.map((c) => `| ${minute(c.at)} | ${c.passed} | ${c.failed} |`)].join('\n'),
        `Drafted by an AI model (${fix.model}) and checked by [Tomorrow Called](https://github.com/kaushikkr-dev092005/tomorrow-called), an agent that lives one week in the future.${fix.refused ? ` ${fix.refused} earlier ${fix.refused === 1 ? 'draft was' : 'drafts were'} refused.` : ''} A person read it before it was sent.`,
      ].join('\n\n'),
    });
    for (const m of messages) this.store.save({ ...m, fix: { ...m.fix!, pullRequest: url } });
    return url;
  }

  #watched(key: string): Watched { const w = this.store.watched().find((x) => keyOf(x) === key); if (!w) throw new Error('That project is not being watched.'); return w; }
}
