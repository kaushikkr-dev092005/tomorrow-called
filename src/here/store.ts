/** Everything the agent remembers, in one SQLite file on the Sprite's durable disk. */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Finding, RoundReport } from '../types.ts';

export interface Watched { name: string; trips: number[]; command?: string; /** Shown on the public page, and open to visitors. */ shown: boolean; /** Someone else's record of the same bug. */ confirmedBy?: string }
export interface Fix { cause: string; summary: string; edits: { path: string; content: string }[]; checks: { at: number; passed: number; failed: number }[]; pullRequest?: string }
export interface Message {
  id: string; repo: string; sha: string;
  calledAt: number; calledFrom: number; breaksAt: number;
  findings: Finding[]; text: string; voice?: string; fix?: Fix;
}

/** One entry per day: how many tests failed at noon UTC. */
export interface Year { repo: string; sha: string; year: number; passed: number; failed: number[]; livedAt: number }

export class Store {
  readonly dir: string;
  #db: DatabaseSync;

  constructor(dir: string) {
    mkdirSync(join(dir, 'voice'), { recursive: true });
    this.dir = dir;
    this.#db = new DatabaseSync(join(dir, 'tomorrow.db'));
    this.#db.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS watched (name TEXT PRIMARY KEY, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS rounds (id INTEGER PRIMARY KEY, repo TEXT NOT NULL, at INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS years (repo TEXT, year INTEGER, json TEXT NOT NULL, PRIMARY KEY (repo, year));
      CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, repo TEXT NOT NULL, at INTEGER NOT NULL, json TEXT NOT NULL);`);
  }

  watched(): Watched[] { return this.#all('SELECT json FROM watched ORDER BY rowid'); }
  watch(w: Watched) { this.#db.prepare('INSERT INTO watched VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET json = excluded.json').run(w.name, JSON.stringify(w)); }
  unwatch(name: string) { this.#db.prepare('DELETE FROM watched WHERE name = ?').run(name); }

  addRound(r: RoundReport) { this.#db.prepare('INSERT INTO rounds (repo, at, json) VALUES (?, ?, ?)').run(r.repo, r.trueNow, JSON.stringify(r)); }
  latestRounds(): RoundReport[] { return this.#all('SELECT json FROM rounds WHERE id IN (SELECT max(id) FROM rounds GROUP BY repo)'); }

  years(): Year[] { return this.#all('SELECT json FROM years ORDER BY rowid'); }
  addYear(y: Year) { this.#db.prepare('INSERT INTO years VALUES (?, ?, ?) ON CONFLICT(repo, year) DO UPDATE SET json = excluded.json').run(y.repo, y.year, JSON.stringify(y)); }

  messages(): Message[] { return this.#all('SELECT json FROM messages ORDER BY at DESC'); }
  message(id: string): Message | undefined { return this.messages().find((m) => m.id === id); }
  save(m: Message) { this.#db.prepare('INSERT INTO messages VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json').run(m.id, m.repo, m.calledAt, JSON.stringify(m)); }
  /** Problems the latest round no longer sees are fixed, so their messages go. */
  keepOnly(repo: string, ids: string[]) {
    for (const m of this.messages()) if (m.repo === repo && !ids.includes(m.id)) this.#db.prepare('DELETE FROM messages WHERE id = ?').run(m.id);
  }

  #all<T>(sql: string): T[] { return this.#db.prepare(sql).all().map((r) => JSON.parse(String(r.json)) as T); }
}
