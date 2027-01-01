import { el, stamp } from './parts.js';

const passes = run => Object.values(run.tests).filter(v => v === 'PASS').length;
const priceCount = view => view.prices.filter(value => value > 0).length;
const date = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const row = (a, b) => el('div', {class:'check-row'}, [el('span', {}, a), el('strong', {}, b)]);

export async function showReplay(root) {
  try {
    const response = await fetch('/repair-log.json');
    if (!response.ok) throw Error('Missing replay');
    const tape = await response.json();
    const { original, startup, effective } = tape.runs;
    const total = startup.fresh.flatMap(r => Object.values(r.tests));
    const failed = startup.continuous.findIndex(item => priceCount(item) < item.prices.length);
    if (failed < 0 || !total.every(x => x === 'PASS') || !total.length) throw Error('No rejected example');
    const dates = el('div', {class:'case-dates',role:'group','aria-label':'Select a recorded UTC date'});
    const paper = el('div', {class:'case-paper'}), facts = el('div',{class:'case-facts'});
    const buttons = startup.continuous.map((v,i) => el('button', {type:'button', onclick: () => select(i)}, date(v.at)));
    dates.append(...buttons);
    function select(index) {
      const a = startup.continuous[index], b = effective.continuous[index], first = original.fresh[index];
      if (a.at !== b.at || a.at !== first.at) throw Error('Mismatched dates');
      buttons.forEach((btn,i) => btn.setAttribute('aria-pressed', String(i === index)));
      const panel = (name, run, view) => {
        const fresh = run.fresh[index], priced = priceCount(view);
        const good = priced === view.prices.length && priced && view.cards && view.orders;
        return el('article', {class:good?'case-good':'case-bad'}, [
          el('h3',{},name),
          row('New shop', passes(fresh) + ' / ' + Object.keys(fresh.tests).length + ' tests passed'),
          row('Still open', priced + ' / ' + view.prices.length + ' priced'),
          el('div',{class:'rolls','aria-label':'Individual prices in shelf order'},view.prices.map(value =>
            el('span',{},'$' + (value/100).toFixed(2)))),
          el('p',{class:'case-verdict'},good ? 'Passed on this date' : 'Rejected on this date')
        ]);
      };
      const detail = el('details',{},[el('summary',{},'Read the execution log for this date'),
        el('pre', {}, [
          'UTC  ' + a.at, 'Shop opened  ' + tape.opened,
          ...[['Original',original],['A',startup],['B',effective]].flatMap(([name,run]) =>
            ['',name,...run.fresh[index].log,...(run.continuous?[JSON.stringify(run.continuous[index])]:[])]),
          '',tape.go,tape.postgres,tape.clock,'Recorded  '+stamp(Date.parse(tape.captured))
        ].join('\n'))]);
      facts.replaceChildren(el('div',{class:'case-pair'},[
        panel('A. Extend prices for one year',startup,a),
        panel('B. Use the latest effective price',effective,b)
      ]), detail);
    }
    paper.append(el('p',{class:'case-caption'},'Repair A passed ' + total.length + ' of ' + total.length +
      ' checks on fresh shops. Both shops below opened on ' + date(tape.opened) + ' and stayed open.'),
      dates,facts,el('div',{class:'case-foot'},[
        el('span',{},'Controlled Go, PostgreSQL and TLS replay with injected dates. These two examples are separate from the agent’s own history.'),
        el('a',{href:'/repair-log.json',download:'tomorrow-called-replay.json'},'Download all checks ↓')]));
    const july = startup.continuous.findIndex(v => v.at.startsWith('2028-07-02') && priceCount(v) === 0);
    select(july < 0 ? failed : july);
    root.replaceChildren(paper);
  } catch {
    root.replaceChildren(el('a',{href:'/repair-log.json'},'Replay unavailable. Open the recorded JSON.'));
  }
}

export function showHistory(root, message) {
  if (!message?.fix) return;
  const {fix, sha} = message;
  root.hidden = false;
  root.append(el('p',{},'Bakery · '+sha.slice(0,8)+' · '+fix.model+' · '+fix.refused+' rejected drafts'));
  const valid = fix.verifiedSha === sha && fix.attempts?.length;
  if (!valid) root.append(el('p',{},'This earlier record only has suite totals. No per-draft trace was recorded.'));
  for (const a of valid ? fix.attempts : [{checks:fix.checks,visits:[]}]) {
    const lines = a.checks.map(c => stamp(c.at)+'  '+(c.baseline ? c.baseline.passed+' passed before → ' : '')+c.passed+' passed, '+c.failed+' failed'+(c.skipped == null ? '' : ', '+c.skipped+' skipped'));
    for (const v of a.visits) lines.push(stamp(v.at)+'  '+v.priced+'/'+v.products+' priced · cards '+(v.cards?'ok':'failed')+' · orders '+(v.orders?'ok':'failed')+' · '+(v.ok?'pass':'fail'));
    root.append(el('pre',{},[...(a.number ? ['Attempt '+a.number+' · '+a.status] : []), ...lines].join('\n')));
  }
}
