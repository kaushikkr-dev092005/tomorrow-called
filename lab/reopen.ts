// On `here`: opens the mended bakery again from the fix that is saved, without asking a model.   node lab/reopen.ts
import { join } from 'node:path';
import * as ahead from '../src/here/ahead.ts';
import { Store } from '../src/here/store.ts';

const store = new Store(process.env.TC_DATA!), fix = store.messages().find((m) => m.repo.endsWith('/shop') && m.fix)?.fix;
if (!fix) throw new Error('There is no saved fix.');
await ahead.mendShop(fix.edits); console.log('The mended shop is open.');
