/**
 * Stands in for the live agent on the backup copy of this page.
 *
 * Everything it gives back was really said or seen, and was recorded from the
 * live one. What wasn't recorded, it says it can't do.
 */
const LIVE = 'https://here-calrs.sprites.app', real = window.fetch.bind(window), DAY = 864e5;
const load = (n) => real(`./recorded/${n}.json`).then((r) => r.json()), state = load('state'), windows = load('windows'), calls = load('calls'), tries = load('lines');
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const play = (events) => new Response(new ReadableStream({ async start(c) { const t0 = performance.now(); for (const { after, ...e } of events) { await new Promise((r) => setTimeout(r, Math.max(0, after * 1000 - (performance.now() - t0)))); c.enqueue(new TextEncoder().encode(`${JSON.stringify(e)}\n`)); } c.close(); } }));

window.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href), path = url.pathname.replace(/^.*?(?=\/(?:api|voice|said)\/)/, ''), body = () => JSON.parse(init.body);
  if (path.startsWith('/voice/')) return real(`.${path}`);
  if (path.startsWith('/said/')) return real(`./recorded${path}`);
  if (path === '/api/state') return json(await state);
  if (path === '/api/window') {
    const s = await state, today = Math.floor(s.now / DAY) * DAY, q = url.searchParams.get('day'), t = q === 'today' ? today : Date.parse(q), runs = (await windows)[url.searchParams.get('mended') ? 'mended' : 'asitis'];
    const run = runs.filter((r) => Date.parse(r.from) <= t).at(-1) ?? runs[0], view = { ...run.view, now: new Date(t + DAY / 2).toISOString() }; if (!view.error) view.saleDaysLeft = run.sale === null ? null : run.sale - Math.round((t - today) / DAY);
    return json({ at: t, view });
  }
  if (path === '/api/call') { const got = (await calls)[body().day]; return got ? play(got) : json({ message: 'This copy is a recording, and nobody rang that day. The live one can.' }, 400); }
  if (path === '/api/line') { const got = (await tries)[body().code]; return got ? play(got) : json({ message: 'This copy is a recording, so it can only play the examples. The live one runs anything.' }, 400); }
  if (path === '/api/hear') return json({ message: 'The operator only works on the live page.' }, 400);
  return real(input, init);
};
state.then((s) => { const p = document.createElement('p'); p.className = 'recording'; p.append(`This is a recording, made on ${new Date(s.now).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. `, Object.assign(document.createElement('a'), { href: LIVE, textContent: 'Try the live one' })); document.body.prepend(p); });
