// Runs on `here`: records the operator's lines, and prints them as a tar for the page to keep.
import { writeFileSync, mkdirSync } from 'node:fs';
import { OPERATOR } from '../src/here/talk.ts';
import { say } from '../src/here/voice.ts';
mkdirSync('/tmp/operator', { recursive: true });
await Promise.all(Object.entries(OPERATOR).map(async ([name, text]) => writeFileSync(`/tmp/operator/${name}.mp3`, (await say('/tmp/said', 'operator', text)).mp3)));
