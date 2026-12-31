/** What the agent does all day: send code ahead, listen, and leave messages. */
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as ahead from './ahead.ts';
import { connected, gateway } from './connectors.ts';
import * as github from './github.ts';
import { draft } from './mechanic.ts';
import type { Message, Store, Watched } from './store.ts';
import { group, speak, when, write } from './words.ts';
import type { RoundEvent } from '../types.ts';

const VOICE = process.env.TC_VOICE ?? 'aura-2-thalia-en';

export class Agent {
  store: Store;
  constructor(store: Store) { this.store = store; }

  async round(w: Watched, watch?: (e: RoundEvent) => void): Promise<Message[]> {
    const repo = await github.getRepo(w.name), slug = ahead.slugOf(repo.name);
    watch?.({ type: 'step', text: `Sending ${repo.name} ahead` });
    await ahead.send(slug, repo.sha, await github.archive(repo));
    const report = await ahead.round({ slug, repo: repo.name, sha: repo.sha, trips: w.trips, ...(w.command ? { command: w.command } : {}) }, watch);
    this.store.addRound(report);

    const messages = await Promise.all(group(report.findings).map(async (findings): Promise<Message> => {
      const id = createHash('sha256').update([repo.name, ...findings.map((f) => f.test.id).sort()].join('\n')).digest('hex').slice(0, 12);
      const old = this.store.message(id), sameCode = old?.sha === repo.sha;
      const m: Message = {
        id, repo: repo.name, sha: repo.sha, calledAt: report.trueNow, calledFrom: report.aheadAt, breaksAt: when(findings[0]!), findings,
        text: write(repo.name, findings, report.trueNow), ...(sameCode && old?.fix ? { fix: old.fix } : {}),
      };
      const voice = await this.#say(id, speak(repo.name, findings, report.trueNow, report.aheadAt));
      if (voice) m.voice = voice;
      return m;
    }));
    for (const m of messages) this.store.save(m);
    this.store.keepOnly(repo.name, messages.map((m) => m.id));
    return messages;
  }

  /** Lives through a whole year before anyone else does. */
  async year(name: string, year: number, watch?: (e: RoundEvent) => void): Promise<void> {
    const r = this.store.latestRounds().find((x) => x.repo.toLowerCase() === name.toLowerCase());
    if (!r) throw new Error('Do a round first, so the code is there.');
    const from = Date.UTC(year, 0, 1, 12), count = (Date.UTC(year + 1, 0, 1, 12) - from) / 86_400_000, failed: number[] = [];
    for await (const e of ahead.days(ahead.slugOf(r.repo), from, count)) {
      if (e.type === 'error') throw new Error(e.message);
      if (e.type === 'day') failed.push(e.failed);
      watch?.(e);
    }
    if (failed.length !== count) throw new Error('The year was cut short.');
    this.store.addYear({ repo: r.repo, sha: r.sha, year, passed: r.home.passed, failed, livedAt: Date.now() });
  }

  async fix(id: string, watch?: (e: RoundEvent) => void): Promise<Message> {
    const m = this.#need(id);
    m.fix = await draft(ahead.slugOf(m.repo), m.findings, watch);
    this.store.save(m);
    return m;
  }

  /** Only ever called from the owner's desk, after they have read the change. */
  async openPullRequest(id: string): Promise<string> {
    const m = this.#need(id);
    if (!m.fix) throw new Error('There is no fix to send yet.');
    if (m.fix.pullRequest) return m.fix.pullRequest;
    const repo = await github.getRepo(m.repo);
    if (repo.sha !== m.sha) throw new Error('The code has changed since this fix was checked. Run a new round first.');
    const day = new Date(m.breaksAt).toISOString().slice(0, 10);
    m.fix.pullRequest = await github.openPullRequest(repo, {
      branch: `tomorrow-called/${day}-${id.slice(0, 6)}`,
      title: `Fix tests that stop passing on ${day}`,
      edits: m.fix.edits,
      body: [
        m.text, `**Why:** ${m.fix.cause}`, `**Change:** ${m.fix.summary}`,
        '**Checked on a computer whose clock was moved to each time:**',
        ['| Time (UTC) | Passed | Failed |', '| --- | --- | --- |', ...m.fix.checks.map((c) => `| ${new Date(c.at).toISOString().slice(0, 16).replace('T', ' ')} | ${c.passed} | ${c.failed} |`)].join('\n'),
        `Tests: ${m.findings.map((f) => `\`${f.test.id}\``).join(', ')}`,
      ].join('\n\n'),
    });
    this.store.save(m);
    return m.fix.pullRequest;
  }

  /** A voicemail, through the Deepgram connector. Without it, messages are only written down. */
  async #say(id: string, text: string): Promise<string | undefined> {
    if (!(await connected()).has('deepgram')) return undefined;
    try {
      const audio = await speech(text);
      const name = `${id}-${createHash('sha256').update(text).digest('hex').slice(0, 8)}.mp3`;
      await writeFile(join(this.store.dir, 'voice', name), audio);
      return name;
    } catch (e) { console.error('voice:', (e as Error).message); return undefined; }
  }

  #need(id: string): Message { const m = this.store.message(id); if (!m) throw new Error('That message is gone.'); return m; }
}

export async function speech(text: string): Promise<Buffer> {
  const res = await fetch(`${await gateway('deepgram')}/v1/speak?model=${VOICE}&encoding=mp3`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Deepgram said ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return Buffer.from(await res.arrayBuffer());
}

export async function listen(audio: Buffer, type: string): Promise<string> {
  const res = await fetch(`${await gateway('deepgram')}/v1/listen?model=nova-3&language=en&smart_format=true`, { method: 'POST', headers: { 'content-type': type }, body: new Uint8Array(audio), signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Deepgram said ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const heard = await res.json() as { results?: { channels?: { alternatives?: { transcript?: string }[] }[] } };
  return heard.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '';
}
