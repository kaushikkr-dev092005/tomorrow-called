/**
 * Asks a language model, through whichever connector is there.
 *
 * Claude is used when it is connected. Otherwise Fly's own OpenRouter connector
 * is, with models that cost nothing: it holds no credit, so Fly refuses any that
 * would. Free models are often busy, so there is a list of them to try.
 */
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { connected, gateway } from './connectors.ts';

export interface Turn { role: 'user' | 'assistant'; content: string }
export interface Thought { text: string; model: string }
type Schema = Parameters<typeof jsonSchemaOutputFormat>[0];

const FREE = (process.env.TC_MODELS ?? 'particle-ai/particle-1:free,nvidia/nemotron-3-ultra-550b-a55b:free,prime-intellect/intellect-4:free,google/gemma-4-31b-it:free,openrouter/free').split(',');

export const canThink = async () => { const c = await connected(); return ['claude', 'anthropic', 'openrouter'].some((p) => c.has(p)); };

/** `from` starts further down the list of free models, for when the first ones have had their chance. */
export async function think(system: string, turns: Turn[], schema: Schema, from = 0, waiting?: (why: string) => void): Promise<Thought> {
  const has = await connected();
  if (has.has('claude') || has.has('anthropic')) return askClaude(system, turns, schema);
  let problems: string[] = [];
  for (let round = 0; round < 24; round++) {
    if (round) { waiting?.('Every free model is busy. Trying again shortly.'); await new Promise((r) => setTimeout(r, 15_000)); }
    problems = [];
    // Two at a time, because any one of them may think for minutes. The first good answer is used, and the other is told to stop.
    for (let i = 0; i < FREE.length; i += 2) {
      const pair = [...new Set([i, i + 1].map((n) => FREE[(n + from) % FREE.length]!))], enough = new AbortController();
      try { return await Promise.any(pair.map((model) => askFree(model, system, turns, schema, enough.signal).catch((e: Error) => { problems.push(`${model}: ${e.message.slice(0, 160)}`); throw e; }))); } catch { /* noted above */ } finally { enough.abort(); }
    }
  }
  throw new Error(`No model was free to help. ${problems.join(' | ')}`);
}

async function askClaude(system: string, messages: Turn[], schema: Schema): Promise<Thought> {
  // The gateway adds the real credential. The SDK only insists that this is not empty.
  const client = new Anthropic({ baseURL: await gateway('claude', 'anthropic'), apiKey: 'held-by-the-gateway' });
  const reply = await client.beta.messages.stream({
    model: 'claude-opus-5-6', max_tokens: 32_000, system, messages,
    output_config: { effort: 'high', format: jsonSchemaOutputFormat(schema) },
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
  }).finalMessage();
  if (reply.stop_reason !== 'end_turn') throw new Error(`Claude gave no usable answer (${reply.stop_reason}).`);
  return { text: reply.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(''), model: reply.model };
}

/** Some free models think for many minutes. If one has not begun to answer by now, ask the next. */
const PATIENCE_MS = 150_000;

/** Streamed, because a model that is thinking would otherwise look like a dead connection. */
async function askFree(model: string, system: string, turns: Turn[], schema: Schema, enough: AbortSignal): Promise<Thought> {
  const res = await fetch(`${await gateway('openrouter')}/v1/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.any([enough, AbortSignal.timeout(280_000)]),
    body: JSON.stringify({ model, stream: true, max_tokens: 30_000, reasoning: { effort: 'medium' }, messages: [{ role: 'system', content: `${system}\n\nReply with one JSON object and nothing else. It must match this schema:\n${JSON.stringify(schema)}` }, ...turns] }),
  });
  if (!res.ok || !res.body) throw new Error(`${res.status} ${(await res.text()).slice(0, 160)}`);
  let rest = '', text = '', who = model;
  const began = performance.now();
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>)) {
    if (!text && performance.now() - began > PATIENCE_MS) throw new Error('It was still thinking.');
    const lines = (rest + chunk).split('\n'); rest = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
      const e = JSON.parse(line.slice(6)) as { model?: string; error?: { message: string }; choices?: { delta?: { content?: string } }[] };
      if (e.error) throw new Error(e.error.message);
      who = e.model ?? who; // openrouter/free says here which one it picked
      text += e.choices?.[0]?.delta?.content ?? '';
    }
  }
  return { text: onlyJson(text), model: who };
}

/** Models like to wrap JSON in a code block, or to say a word about it first. */
export function onlyJson(text: string): string {
  const from = text.indexOf('{'), to = text.lastIndexOf('}');
  if (from < 0 || to < from) throw new Error('It did not answer in JSON.');
  // A line break inside a string has to be written \\n in JSON. Some models forget.
  const json = text.slice(from, to + 1).replace(/"(?:[^"\\]|\\.)*"/gs, (s) => s.replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, '\\t'));
  JSON.parse(json);
  return json;
}
