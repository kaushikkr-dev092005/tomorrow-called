"""Run a controlled demonstration on the real Go bakery tests, TLS and a private
Postgres cluster. Only copies in a scratch folder are instrumented. No host
clock changes, existing database access, model calls or public network services.
Run as an unprivileged user with Go, initdb, postgres and pg_ctl on PATH.
"""
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import socket
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SHOP = ROOT / 'shop'
CASES = ['TestTheShopOpens', 'TestNothingIsFree', 'TestTheSaleHasNotAlreadyEnded',
         'TestItTakesCards', 'TestItTakesOrders']
OPEN = '2027-01-01T12:00:00Z'
DATES = [OPEN, '2027-06-15T12:00:00Z', '2028-02-29T12:00:00Z',
         '2028-07-02T12:00:00Z', '2038-01-19T12:00:00Z']
# The test application, SQL and TLS verifier read the same controlled date.
CLOCK = r'''
package main

import (
    "os"
    "strings"
    "time"
    "sync/atomic"
)

var clockValue atomic.Int64
func init() { move(os.Getenv("TC_CHECK_TIME")) }
func move(day string) {
    t, err := time.Parse(time.RFC3339, day)
    if err != nil { panic(err) }
    clockValue.Store(t.Unix())
}
func readClock() time.Time { return time.Unix(clockValue.Load(), 0).UTC() }
func atClock(q string) string {
    return strings.ReplaceAll(q, "now()", "timestamptz '" + readClock().Format(time.RFC3339) + "'")
}
'''
STAY = r'''
package main

import (
    "testing"
    "encoding/json"
    "fmt"
    "os"
    "strings"
)

// visit opens just once, with its test schema intact between requests.
func TestStayOpen(t *testing.T) {
    move(os.Getenv("TC_START"))
    store := openVisit(t)
    for _, date := range strings.Split(os.Getenv("TC_DATES"), ",") {
        move(date)
        w, err := store.Window()
        if err != nil { t.Fatal(err) }
        cents := []int{}
        for _, item := range w.Loaves { cents = append(cents, item.Cents) }
        out, _ := json.Marshal(map[string]any{"at":w.Now, "prices":cents,
          "cards":w.Cards.OK, "orders":w.Orders.OK, "saleDays":w.SaleDaysLeft})
        fmt.Println("TC_WINDOW", string(out))
    }
}
'''

def replace(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f'Bakery changed, review adapter for {old!r}')
    return text.replace(old, new)

def prepare(dest, port, policy):
    shutil.copytree(SHOP, dest)
    source = (SHOP/'shop.go').read_text()
    original_tests = tests = (SHOP/'shop_test.go').read_text()
    till = (SHOP/'till.go').read_text()
    def save(name, text):
        (dest/name).write_text(text)
    # Only the private socket, database selection and visit helper are adapted.
    tests = replace(tests, 'host=/var/run/postgresql dbname=bakery', f'host=127.0.0.1 port={port} dbname=postgres user=review')
    # Fail closed if the private server is absent. The standard suite otherwise skips.
    tests = replace(tests, '/var/run/postgresql/.s.PGSQL.5432', str(dest.parent/'db'/'postmaster.pid'))
    tests = replace(tests, 'func visit(t *testing.T) *Window {', 'func openVisit(t *testing.T) *Shop {')
    tests = replace(tests, 'w, err := shop.Window()', 'return shop\n}\nfunc visit(t *testing.T) *Window {\n w, err := openVisit(t).Window()')
    if tests.split('func TestTheShopOpens', 1)[1] != original_tests.split('func TestTheShopOpens', 1)[1]:
        raise ValueError('A test assertion changed')
    source = source.replace('time.Now()', 'readClock()').replace('time.Until(ends.AddDate(0, 0, 1))','ends.AddDate(0, 0, 1).Sub(readClock())')
    source = source.replace('RootCAs: trusted', 'RootCAs: trusted, Time: readClock')
    source, hits = re.subn(r'((?:s\.books\.(?:Query|QueryRow)|tx\.Exec)\()(`[^`]*now\(\)[^`]*`)(\))', r'\1atClock(\2)\3', source)
    if hits != 3: raise ValueError('Expected three clock-dependent SQL statements')
    if policy != 'original':
        # Both candidates fix the four non-pricing bugs in exactly the same way.
        source = replace(source, 'make_date(extract(year FROM now())::int - 1, extract(month FROM now())::int, extract(day FROM now())::int)', "(now() - interval '1 year')::date")
        source = replace(source, 'w.SaleDaysLeft = &left', 'if left >= 0 { w.SaleDaysLeft = &left }')
        source = replace(source, 'books.Exec(schema)', 'books.Exec(schema + "\\nALTER TABLE orders ALTER COLUMN placed_at TYPE bigint;")')
        till = replace(till, 'return c.current, nil', '''if !readClock().Before(c.expires) {
               if err := c.Renew(readClock()); err != nil { return nil, err }
           }
           return c.current, nil''')
        if policy == 'startup':
            source = replace(source, 'cards := &http.Client{', '''if _, err := books.Exec("UPDATE prices SET valid_to = $1", readClock().AddDate(1,0,0)); err != nil { return nil, err }
            cards := &http.Client{''')
        else:
            source = replace(source, 'LEFT JOIN prices p ON p.loaf = l.name AND now()::date BETWEEN p.valid_from AND p.valid_to',
                '''LEFT JOIN LATERAL (SELECT cents FROM prices WHERE loaf = l.name
                AND valid_from <= now()::date ORDER BY valid_from DESC LIMIT 1) p ON true''')
    save('shop.go',source)
    save('till.go',till)
    save('shop_test.go',tests)
    save('replay_clock.go',CLOCK)
    save('replay_stay_test.go',STAY)
    subprocess.run(['go','test','-c','-o','./replay.test'],cwd=dest,check=True,timeout=210)

def run(dest, day, secret, stay=False):
    tests = ['TestStayOpen'] if stay else CASES
    p = subprocess.run(['./replay.test','-test.v','-test.run','^('+'|'.join(tests)+')$','-test.timeout=45s'],
        cwd=dest, env=dict(os.environ, PGPASSWORD=secret, TC_CHECK_TIME=day, TC_START=OPEN, TC_DATES=','.join(DATES), TZ='UTC'),
        text=True,capture_output=True,timeout=60)
    if p.returncode not in [0,1]: raise RuntimeError(p.stderr[-800:])
    events = p.stdout.splitlines()
    result = {s.split()[2]: s.split()[1].rstrip(':') for s in events if s.startswith(('--- PASS:', '--- FAIL:', '--- SKIP:'))}
    if set(result)!=set(tests) or 'SKIP' in result.values() or (p.returncode==0)!=all(v=='PASS' for v in result.values()):
        raise ValueError(p.stdout[-1500:]+p.stderr[-400:])
    if stay:
        if p.returncode: raise ValueError(p.stdout[-1500:])
        views = [json.loads(s.split(' ',1)[1]) for s in events if s.startswith('TC_WINDOW ')]
        if [w['at'] for w in views]!=DATES: raise ValueError('Incomplete window log')
        return views
    return {'at':day,'tests':result,'log':[s for s in events if s.startswith('--- ')]}

def experiment():
    if os.getuid()==0: raise RuntimeError('Run initdb as an unprivileged user')
    capture = {'format':1, 'kind':'Controlled Go replay', 'captured':dt.datetime.now(dt.timezone.utc).isoformat(),
        'go':subprocess.check_output(['go','version'],text=True).strip(),
        'postgres':subprocess.check_output(['postgres','-V'],text=True).strip(),
        'source':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(SHOP.iterdir()) if p.suffix in ('.sql','.go','.mod','.sum')},
        'clock':'Injected UTC in the Go server, SQL and TLS client. One process and database schema per stay-open trial.',
        'origin':'Two controlled candidates. This replay is separate from the live model history.',
        'opened':OPEN, 'runs':{}}
    with tempfile.TemporaryDirectory(prefix='tc-replay-',dir='/tmp') as base:
        base=Path(base)
        cluster=base/'db'
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            port = s.getsockname()[1]
        secret=secrets.token_hex(24)
        password=base/'init'
        password.write_text(secret+'\n')
        subprocess.run(['initdb','-D',cluster,'-U','review','--auth=scram-sha-256',f'--pwfile={password}','--no-locale','--encoding=UTF8'],stdout=subprocess.DEVNULL,check=True)
        password.unlink()
        ctl=['pg_ctl','-D',cluster,'-w']
        subprocess.run([*ctl,'-l',base/'log','-o',f"-c unix_socket_directories='' -c listen_addresses=127.0.0.1 -p {port} -c timezone=UTC",'start'],stdout=subprocess.DEVNULL,check=True)
        try:
            for policy in ('original','startup','effective'):
                dest=base/policy
                prepare(dest,port,policy)
                check={'fresh':[run(dest,day,secret) for day in DATES]}
                if policy!='original':
                    if any('PASS'!=v for run1 in check['fresh'] for v in run1['tests'].values()): raise ValueError(check)
                    check['continuous']=run(dest,OPEN,secret,True)
                    for row in check['continuous']:
                        if len(row['prices'])!=6 or not row['cards'] or not row['orders']: raise ValueError(row)
                        free = policy=='startup' and row['at']>='2028-02-01'
                        if not all((x==0 if free else x>0) for x in row['prices']): raise ValueError(row)
                else:
                    if check['fresh'][1]['tests']['TestNothingIsFree']!='FAIL': raise ValueError(check)
                capture['runs'][policy]=check
        finally:
            subprocess.run([*ctl,'stop','-m','fast'],check=True,stdout=subprocess.DEVNULL)
    return capture

if __name__=='__main__':
    json.dump(experiment(),sys.stdout,indent=2)
    print()
