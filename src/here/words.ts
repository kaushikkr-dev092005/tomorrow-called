/** Turns findings into a message a person can act on. Every fact comes from a run; nothing is generated. */
import type { Finding } from '../types.ts';

const DAY = 86_400_000;

/** Findings that start at the same moment are one problem, so they make one message. */
export function group(findings: Finding[]): Finding[][] {
  const groups: Finding[][] = [];
  for (const f of [...findings].sort((a, b) => a.moment.before - b.moment.before)) {
    const last = groups.at(-1)?.[0];
    if (last && last.shape === f.shape && f.moment.after < last.moment.before && last.moment.after < f.moment.before) groups.at(-1)!.push(f);
    else groups.push([f]);
  }
  return groups;
}

export const when = (f: Finding) => (f.culprit && f.culprit.at > f.moment.after && f.culprit.at <= f.moment.before ? f.culprit.at : f.moment.landmark ?? f.moment.before);

export function write(repo: string, fs: Finding[], now: number): string {
  const f = fs[0]!, at = when(f), project = repo.split('/')[1]!;
  const day = new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const time = new Date(at).toISOString().slice(11, 16);
  const count = fs.length === 1 ? 'A test' : `${fs.length} tests`;
  const verb = fs.length === 1 ? 'stops' : 'stop';
  const days = Math.max(0, Math.floor((at - now) / DAY));
  const left = days === 0 ? 'That is today.' : days === 1 ? 'You have one day.' : `You have ${days} days.`;
  const name = f.culprit?.file.split('/').at(-1);
  const culprit = !f.culprit ? '' : f.culprit.text.startsWith('certificate') ? ` It looks like a certificate running out, in ${name}.` : ` It looks like the date in ${name}, line ${f.culprit.line}.`;
  const shape = f.shape === 'some-days' ? ' It comes and goes, so it will look random.' : '';
  return `${count} in ${project} ${verb} passing on ${day}${time === '00:00' ? '' : ` at ${time} UTC`}.${culprit}${shape} ${left}`;
}

/** The same message, for speaking aloud. File names are read badly, so they stay on paper. */
export function speak(repo: string, fs: Finding[], now: number, from: number): string {
  const there = new Date(from).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const body = write(repo, fs, now).replace(/ It looks like the date in \S+, line \d+\./, ' I wrote down which line it is.').replace(/ It looks like a certificate running out, in \S+\./, ' It looks like a certificate running out.').replaceAll('-', ' ').replace(' UTC', ' universal time');
  return `Hi. It's me, calling from next week. It's ${there} here. ${body} Call me back.`;
}
