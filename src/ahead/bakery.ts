/**
 * The bakery on this computer: a Go server, Postgres and a card machine with a
 * certificate. All of them read the machine's own clock, so moving that moves
 * the whole shop, which faking the time for one program can't do.
 */
import { execFile, spawn } from 'node:child_process';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import { promisify } from 'node:util';
import type { MachineClock } from './clock.ts';
import type { ShopWindow } from '../types.ts';

const exec = promisify(execFile);
const SOURCE = join(import.meta.dirname, '../../shop');
const MENDED = '/srv/tomorrow/shop-mended', DAY = 86_400_000;

/** The latest day the mended shop has seen since it was opened. Not known after this program restarts. */
let latest = Infinity;

export async function look(clock: MachineClock, at: number, mended: boolean): Promise<ShopWindow> {
  const view = await see(clock, at, mended);
  if (!mended) return view;
  // Time never runs backwards for a real shop, but visitors go where they like. If the card machine has renewed
  // its certificate on some later day, the shop is opened again today and lives forward from there.
  if (at < latest && view.error === undefined && !view.cards.ok && / is before /.test(view.cards.error ?? '')) {
    await clock.during(Math.floor(clock.trueNow() / DAY) * DAY, reopen); latest = at;
    return see(clock, at, mended);
  }
  latest = latest === Infinity ? at : Math.max(latest, at);
  return view;
}

const see = (clock: MachineClock, at: number, mended: boolean) => clock.during(at, async () => {
  const res = await fetch(`http://127.0.0.1:${mended ? 9001 : 9000}/window`, { signal: AbortSignal.timeout(6000) });
  return await res.json() as ShopWindow;
});

async function reopen(): Promise<void> {
  await exec('sudo', ['-n', 'systemctl', 'restart', 'bakery-mended-till']);
  await opened();
}
async function opened(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const view = await fetch('http://127.0.0.1:9001/window').then((r) => r.json() as Promise<ShopWindow>).catch(() => undefined);
    if (view && (view.error !== undefined || view.cards.ok)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('The mended shop did not open.');
}

/**
 * Opens a second shop from repaired code, the way a real one would be repaired:
 * it takes over the old shop's books as they are, today, and is then left running.
 * It runs as the user that owns nothing.
 */
export async function openMended(clock: MachineClock, edits: { path: string; content: string }[]): Promise<void> {
  await clock.goHome();
  const code = join(MENDED, 'code');
  await exec('sudo', ['-n', 'rm', '-rf', MENDED]);
  await exec('sudo', ['-n', 'install', '-d', '-o', String(process.getuid!()), MENDED]);
  await mkdir(code, { recursive: true });
  await cp(SOURCE, code, { recursive: true });
  for (const e of edits) {
    const to = normalize(join(code, e.path));
    if (!to.startsWith(code + sep)) throw new Error('That file is outside the shop.');
    await mkdir(dirname(to), { recursive: true }); await writeFile(to, e.content);
  }
  await exec('go', ['build', '-o', join(MENDED, 'shop'), '.'], { cwd: code, env: { ...process.env, CGO_ENABLED: '0' } });
  await rm(code, { recursive: true });
  const unit = (name: string, after: string, args: string) => `[Unit]\nDescription=Early Riser, mended: ${name}\nAfter=${after}\nStartLimitIntervalSec=0\n${name === 'shop' ? 'PartOf=bakery-mended-till.service\n' : ''}\n[Service]\nUser=traveller\nWorkingDirectory=${MENDED}/run\n${name === 'till' ? 'ExecStartPre=/bin/rm -f till.pem\n' : ''}ExecStart=${MENDED}/shop ${args}\nRestart=always\nRestartSec=1\nNoNewPrivileges=yes\nProtectSystem=strict\nReadWritePaths=${MENDED}/run\nIPAddressDeny=any\nIPAddressAllow=localhost\n\n[Install]\nWantedBy=multi-user.target\n`;
  await exec('sudo', ['-n', 'install', '-d', '-o', 'traveller', join(MENDED, 'run')]);
  await exec('sudo', ['-n', 'systemctl', 'stop', 'bakery-mended-shop', 'bakery-mended-till']).catch(() => {});
  await exec('sudo', ['-n', '-u', 'postgres', 'psql', '-qd', 'bakery', '-c', 'DROP SCHEMA IF EXISTS mended CASCADE']);
  await oldBooks();
  for (const [name, after, args] of [['till', 'network.target', '-till-addr 127.0.0.1:9444 till'], ['shop', 'postgresql.service bakery-mended-till.service', '-addr 127.0.0.1:9001 -space mended -till-addr 127.0.0.1:9444']] as const) {
    const tmp = join(MENDED, `${name}.service`);
    await writeFile(tmp, unit(name, after, args));
    await exec('sudo', ['-n', 'mv', tmp, `/etc/systemd/system/bakery-mended-${name}.service`]);
  }
  await exec('sudo', ['-n', 'systemctl', 'daemon-reload']);
  await exec('sudo', ['-n', 'systemctl', 'reset-failed', 'bakery-mended-till', 'bakery-mended-shop']).catch(() => {});
  await exec('sudo', ['-n', 'systemctl', 'enable', '-q', 'bakery-mended-till', 'bakery-mended-shop']);
  await exec('sudo', ['-n', 'systemctl', 'restart', 'bakery-mended-till']);
  await exec('sudo', ['-n', 'systemctl', 'start', 'bakery-mended-shop']);
  await opened(); latest = clock.trueNow();
}

/** Has the old shop write up a set of books for the mended one to inherit. */
async function oldBooks(): Promise<void> {
  const old = spawn('sudo', ['-n', '-u', 'traveller', '/srv/tomorrow/shop/shop', '-addr', '127.0.0.1:9002', '-space', 'mended', '-trust', '/srv/tomorrow/shop/till.pem'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) {
      if ((await fetch('http://127.0.0.1:9002/window').catch(() => undefined))?.ok) return;
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error('The old books could not be opened.');
  } finally { await exec('sudo', ['-n', 'pkill', '-f', 'shop -addr 127.0.0.1:9002']).catch(() => {}); old.kill(); }
}
