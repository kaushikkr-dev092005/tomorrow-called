/** Speaking and listening, through the Deepgram connector. */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { connected, gateway } from './connectors.ts';

export const VOICES = { agent: process.env.TC_VOICE ?? 'flux-maeve-en', operator: process.env.TC_OPERATOR ?? 'flux-florence-en' };
/** A little quicker than its natural pace, because nobody dawdles on a call this long-distance. */
const SPEED = '1.1';
export type Who = keyof typeof VOICES;

export const canSpeak = async () => (await connected()).has('deepgram');

/** The same words are only ever made once. Most of a call has been said before. */
export async function say(dir: string, who: Who, text: string): Promise<{ file: string; mp3: Buffer }> {
  const file = `${createHash('sha256').update(`${VOICES[who]}|${SPEED}|${text}`).digest('hex').slice(0, 20)}.mp3`, path = join(dir, file);
  if (existsSync(path)) return { file, mp3: await readFile(path) };
  const res = await fetch(`${await gateway('deepgram')}/v2/speak?model=${VOICES[who]}&encoding=mp3&speed=${SPEED}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Deepgram said ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const mp3 = Buffer.from(await res.arrayBuffer());
  await mkdir(dir, { recursive: true }); await writeFile(path, mp3);
  return { file, mp3 };
}

export async function listen(audio: Buffer, type: string): Promise<string> {
  const res = await fetch(`${await gateway('deepgram')}/v1/listen?model=nova-3&language=en&smart_format=true`, { method: 'POST', headers: { 'content-type': type }, body: new Uint8Array(audio), signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Deepgram said ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const heard = await res.json() as { results?: { channels?: { alternatives?: { transcript?: string }[] }[] } };
  return heard.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '';
}
