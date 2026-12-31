/** Reads code and opens pull requests through the GitHub connector. */
import { gateway } from './connectors.ts';

export interface Repo { name: string; branch: string; sha: string; canPush: boolean; isPrivate: boolean }
export interface FileEdit { path: string; content: string }

const NAME = /^[\w.-]+\/[\w.-]+$/;

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${await gateway('github')}${path}`, {
    method: init.method ?? 'GET',
    headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'tomorrow-called', ...(init.body ? { 'content-type': 'application/json' } : {}) },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`GitHub said ${res.status} for ${path}: ${(await res.text()).slice(0, 300)}`);
  return await res.json() as T;
}

export async function getRepo(name: string): Promise<Repo> {
  if (!NAME.test(name)) throw new Error('Write the repository as owner/name.');
  const r = await api<{ full_name: string; default_branch: string; private: boolean; permissions?: { push?: boolean } }>(`/repos/${name}`);
  const { object } = await api<{ object: { sha: string } }>(`/repos/${name}/git/ref/heads/${encodeURIComponent(r.default_branch)}`);
  return { name: r.full_name, branch: r.default_branch, sha: object.sha, canPush: r.permissions?.push === true, isPrivate: r.private };
}

/** The code travels to the other computer as an archive, so that computer needs no access to GitHub at all. */
export async function archive(repo: Repo): Promise<ReadableStream<Uint8Array>> {
  const res = await fetch(`${await gateway('github')}/repos/${repo.name}/tarball/${repo.sha}`, { headers: { 'user-agent': 'tomorrow-called' }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok || !res.body) throw new Error(`GitHub would not send the code (${res.status}).`);
  return res.body;
}

/** One commit on a new branch. Never touches the default branch. */
export async function openPullRequest(repo: Repo, p: { branch: string; title: string; body: string; edits: FileEdit[] }): Promise<string> {
  if (!repo.canPush) throw new Error(`You do not have write access to ${repo.name}, so the fix stays a draft.`);
  const base = await api<{ tree: { sha: string } }>(`/repos/${repo.name}/git/commits/${repo.sha}`);
  const modes = new Map((await api<{ tree: { path: string; mode: string }[] }>(`/repos/${repo.name}/git/trees/${base.tree.sha}?recursive=1`)).tree.map((t) => [t.path, t.mode]));
  const tree = await api<{ sha: string }>(`/repos/${repo.name}/git/trees`, { method: 'POST', body: { base_tree: base.tree.sha, tree: p.edits.map((e) => ({ path: e.path, mode: modes.get(e.path) ?? '100644', type: 'blob', content: e.content })) } });
  const commit = await api<{ sha: string }>(`/repos/${repo.name}/git/commits`, { method: 'POST', body: { message: p.title, tree: tree.sha, parents: [repo.sha] } });
  await api(`/repos/${repo.name}/git/refs`, { method: 'POST', body: { ref: `refs/heads/${p.branch}`, sha: commit.sha } });
  return (await api<{ html_url: string }>(`/repos/${repo.name}/pulls`, { method: 'POST', body: { title: p.title, head: p.branch, base: repo.branch, body: p.body } })).html_url;
}
