/** Everything the agent remembers, in one SQLite file on the Sprite's durable disk. */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Fix } from './mechanic.ts';
import type { Finding, RoundReport } from '../types.ts';

export interface Watched {
  /** owner/name on GitHub. */
  name: string;
  /** Only this folder of it. */
  folder?: string;
  /** What to call it out loud. */
  title?: string;
  trips: number[];
  command?: string;
  /** On the public page, and open to visitors. */
  shown: boolean;
  /** Someone else's record of the same bug. */
  confirmedBy?: string;
}
export const keyOf = (w: { name: string; folder?: string }) => (w.folder ? `${w.name}/${w.folder}` : w.name);
export const titleOf = (w: Watched) => w.title ?? keyOf(w).split('/').at(-1)!;

export interface Message {
  id: string; repo: string; project: string; sha: string;
  calledAt: number; calledFrom: number; breaksAt: number;
  findings: Finding[]; text: string;
  fix?: Fix & { pullRequest?: string };
}

/** One entry per day: how many tests failed at noon UTC. */
export interface Year { repo: string; sha: string; year: number; passed: number; failed: number[]; livedAt: number }
/** What it says when it rings, and where each sentence is kept. */
export interface Incoming { from: number; lines: { text: string; file?: string }[] }

export class Store {
  readonly dir: string;
  readonly said: string;
  #db: DatabaseSync;

  constructor(dir: string) {
    this.dir = dir; this.said = join(dir, 'said');
    mkdirSync(this.said, { recursive: true });
    this.#db = new DatabaseSync(join(dir, 'tomorrow.db'));
    this.#db.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS watched (name TEXT PRIMARY KEY, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS rounds (id INTEGER PRIMARY KEY, repo TEXT NOT NULL, at INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS years (repo TEXT, year INTEGER, json TEXT NOT NULL, PRIMARY KEY (repo, year));
      CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, repo TEXT NOT NULL, at INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS notes (name TEXT PRIMARY KEY, json TEXT NOT NULL);`);
  }

  watched(): Watched[] { return this.#all('SELECT json FROM watched ORDER BY rowid'); }
  watch(w: Watched) { this.#db.prepare('INSERT INTO watched VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET json = excluded.json').run(keyOf(w), JSON.stringify(w)); }
  unwatch(key: string) { this.#db.prepare('DELETE FROM watched WHERE name = ?').run(key); }

  addRound(r: RoundReport) { this.#db.prepare('INSERT INTO rounds (repo, at, json) VALUES (?, ?, ?)').run(r.repo, r.trueNow, JSON.stringify(r)); }
  latestRounds(): RoundReport[] { return this.#all('SELECT json FROM rounds WHERE id IN (SELECT max(id) FROM rounds GROUP BY repo)'); }

  years(): Year[] { return this.#all('SELECT json FROM years ORDER BY rowid'); }
  addYear(y: Year) { this.#db.prepare('INSERT INTO years VALUES (?, ?, ?) ON CONFLICT(repo, year) DO UPDATE SET json = excluded.json').run(y.repo, y.year, JSON.stringify(y)); }

  /** The first version did not write down what a project is called. */
  messages(): Message[] { return this.#all<Message>('SELECT json FROM messages ORDER BY at DESC').map((m) => ({ ...m, project: m.project ?? m.repo.split('/').at(-1)! })); }
  message(id: string): Message | undefined { return this.messages().find((m) => m.id === id); }
  save(m: Message) { this.#db.prepare('INSERT INTO messages VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json').run(m.id, m.repo, m.calledAt, JSON.stringify(m)); }
  /** Problems the latest round no longer sees are fixed, so their messages go. */
  keepOnly(repo: string, ids: string[]) {
    for (const m of this.messages()) if (m.repo === repo && !ids.includes(m.id)) this.#db.prepare('DELETE FROM messages WHERE id = ?').run(m.id);
  }

  note<T>(name: string): T | undefined { return this.#all<T>(`SELECT json FROM notes WHERE name = '${name.replaceAll("'", "''")}'`)[0]; }
  setNote(name: string, value: unknown) { this.#db.prepare('INSERT INTO notes VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET json = excluded.json').run(name, JSON.stringify(value)); }

  #all<T>(sql: string): T[] { return this.#db.prepare(sql).all().map((r) => JSON.parse(String(r.json)) as T); }
}
