/**
 * Finds the services this Sprite may use. Keys stay with Fly's gateway: nothing
 * in this program, or on this computer, ever holds one.
 */
const LIST = 'http://sprite.internal/v1/gateway/list';
// Ages are measured with the wall clock. performance.now() stands still while a Sprite
// sleeps, so anything timed with it looks fresh after a night's rest.
let cache: { at: number; bases: Map<string, string> } | undefined;

export class NotConnected extends Error {
  provider: string;
  constructor(provider: string) {
    super(`The ${provider} connector is not set up for this Sprite.`);
    this.provider = provider;
  }
}

export async function connected(): Promise<Map<string, string>> {
  if (cache && Date.now() - cache.at < 60_000) return cache.bases;
  const bases = new Map<string, string>();
  try {
    const res = await fetch(LIST, { signal: AbortSignal.timeout(5000) });
    const { connections = [] } = await res.json() as { connections?: { provider: string; gateway_base_url?: string }[] };
    for (const c of connections) if (c.gateway_base_url && !bases.has(c.provider)) bases.set(c.provider, c.gateway_base_url.replace(/\/$/, ''));
  } catch { /* not on a Sprite, or the gateway is briefly away: treat as nothing connected */ }
  if (bases.size) cache = { at: Date.now(), bases }; // never remember "nothing": someone may be connecting it right now
  return bases;
}

export async function gateway(...providers: string[]): Promise<string> {
  const bases = await connected();
  for (const p of providers) { const base = bases.get(p); if (base) return base; }
  throw new NotConnected(providers[0]!);
}
