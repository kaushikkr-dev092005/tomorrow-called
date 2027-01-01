import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateIn } from '../src/here/heard.ts';

const now = Date.parse('2026-12-31T09:00:00Z'); // a Thursday
const day = (said: string) => { const t = dateIn(said, now); return t === undefined ? undefined : new Date(t).toISOString().slice(0, 10); };

for (const [said, want] of Object.entries({
  'What about the twentieth of April?': '2027-04-20', 'April 20th, 2027.': '2027-04-20', 'Go to April twenty first twenty twenty eight': '2028-04-21',
  'Second of March': '2027-03-02', 'tomorrow': '2027-01-01', 'next Friday': '2027-01-01', 'How is it on Thursday?': '2027-01-07', 'in three months': '2027-03-31',
  'in a week': '2027-01-07', 'next year please': '2027-12-31', 'two thousand and thirty eight': '2038-01-01', 'Christmas': '2027-12-25', 'New Year 2030': '2030-01-01', 'January 19, 2038': '2038-01-19',
  'I ran the tests on this side, and two and Tough Cookie are going to break on the April 18.': '2027-04-18',
  'two tests fail on the eighteenth of April 2027': '2027-04-18',
  'Try April second please': '2027-04-02',
  'February 29th': '2028-02-29', '29 February 2027': undefined,
  'Try zero April 2027': undefined,
  'thirty first of April': undefined, 'hello, how are you?': undefined,
})) test(`hears "${said}"`, () => assert.equal(day(said), want));
