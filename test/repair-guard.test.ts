import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { verifyRepair, compareRepair } from '../src/ahead/round.ts';
import { canReuse } from '../src/here/agent.ts';
import { evaluate, type Trial } from '../src/here/mechanic.ts';
import type { Message } from '../src/here/store.ts';
import type { Outcome, TestResult, Finding } from '../src/types.ts';

const rows = (states: Record<string, Outcome>) => new Map<string,TestResult>(Object.entries(states).map(([id, outcome]) => [id,{id,outcome}]));
const run = (at:number, states:Record<string,Outcome>) => ({at,ms:1,results:rows(states)});
const finding: Finding = { test:{id:'A',outcome:'fail'}, moment:{after:80,before:90}, shape:'for-good', probes:[] };
const times = [20,90,150];

test('a regression visible only in the future invalidates a seemingly successful fix', async () => {
  const seen:number[]=[];
  const result=await verifyRepair(times,['A'],async at => { seen.push(at); return run(at,{A:at>20?'fail':'pass',B:'pass'}); },
    async at => run(at,{A:'pass',B:at===150?'fail':'pass'}));
  assert.deepEqual(seen,times);
  assert.equal(result.ok,false);
  assert.equal(result.broken[0]?.id,'B');
  assert.equal(result.checks[2]?.regressions,1);
  assert.equal(result.checks[2]?.baseline?.passed,1);
});

test('skipped, missing and new failures are errors even when totals are unchanged',()=>{
  const bad=compareRepair(rows({A:'pass',B:'pass',C:'skip',D:'fail'}),rows({A:'skip',C:'fail',D:'fail',E:'pass',F:'fail'}),['A']);
  assert.deepEqual(bad.map(r=>r.id).sort(),['A','B','C','F']);
});

test('an unrelated pre-existing failure may remain, but a target must always pass',()=>{
  const before=rows({A:'fail',B:'fail'}), after=rows({A:'pass',B:'fail'});
  assert.deepEqual(compareRepair(before,after,['A']),[]);
  assert.equal(compareRepair(before,after,['A','B']).length,1);
});

test('a failed baseline aborts verification, and an empty candidate cannot pass',async()=>{
  await assert.rejects(verifyRepair([20],['a'],async at=>run(at,{}),async at=>run(at,{a:'pass'})),/Missing/);
  assert.equal((await verifyRepair([20],['a'],async at=>run(at,{a:'pass'}),async at=>run(at,{}))).ok,false);
  await assert.rejects(verifyRepair([],[],async at=>run(at,{}),async at=>run(at,{})),/requires/);
});

test('model trial keeps the green checks and the actual failed stateful observation',async()=>{
  const test: Trial={about:'existing shop',run:async(_edits,at,visits)=>{
    visits.push({at:at[0]!,observedAt:'2028-07-02',products:6,priced:0,cards:true,orders:true,ok:false});
    return 'The prices ran out.';
  }};
  const result=await evaluate({slug:'example',sha:'abc'},[finding],[],1,undefined,test,
    async r=>verifyRepair([1,...r.at],r.tests,async at=>run(at,{A:'fail'}),async at=>run(at,{A:'pass'})));
  assert.equal(result.attempt.status,'trial-failed');
  assert.equal(result.attempt.visits[0]?.priced,0);
  assert.equal(result.attempt.checks.length,3);
  assert.equal(result.result.ok,true);
});

test('an incomplete or legacy worker cannot authorize a repair',async()=>{
  const r=await evaluate({slug:'example'},[finding],[],1,undefined,undefined,async()=>({ok:true,checks:[{at:90,passed:1,failed:0}],broken:[]}));
  assert.equal(r.attempt.status,'tests-failed');
});

test('all findings count, even when the drafting context was limited to ten',async()=>{
  const findings = Array.from({length:12},(_,i)=>({...finding,test:{...finding.test,id:'T'+i},moment:{after:80+i,before:90+i}}));
  const result=await evaluate({slug:'e',sha:'123'},findings,[],2,undefined,undefined,async r=>{
    assert.equal(r.sha,'123'); assert.equal(r.tests.length,12); assert.equal(r.at.length,13);
    const ok = async (at:number) => run(at,Object.fromEntries(r.tests.map(name=>[name,'pass'])));
    return verifyRepair([1,...r.at],r.tests,ok,ok);
  });
  assert.equal(result.attempt.status,'verified');
});

test('never transfer verification to a different commit or to a newly discovered date',()=>{
  const previous={sha:'old',fix:{verifiedSha:'old',verifiedTests:['A'],checks:[{at:90,baseline:{passed:1},regressions:0}]}} as Message;
  assert.ok(canReuse(previous,'old',[finding]));
  assert.ok(!canReuse(previous,'new',[finding]));
  assert.ok(!canReuse(previous,'old',[{...finding,moment:{after:90,before:91}}]));
  assert.ok(!canReuse(previous,'old',[{...finding, test:{id:'another',outcome:'fail'}}]));
  delete previous.fix!.verifiedSha;
  assert.ok(!canReuse(previous,'old',[finding]));
});

test('recorded replay is bound to this shop and all five named tests',()=>{
  const root = new URL('../',import.meta.url);
  const tape=JSON.parse(readFileSync(new URL('src/web/repair-log.json',root),'utf8'));
  for(const [file,sum] of Object.entries(tape.source)) {
    assert.equal(createHash('sha256').update(readFileSync(new URL('shop/'+file,root))).digest('hex'),sum,file);
  }
  const ids=Array.from(readFileSync(new URL('shop/shop_test.go',root),'utf8').matchAll(/^func (Test\w+)\(/gm),m=>m[1]).sort();
  assert.equal(ids.length,5);
  const {startup,effective,original}=tape.runs;
  assert.equal(original.fresh[1].tests.TestNothingIsFree,'FAIL');
  for(const run of [startup,effective]) {
    assert.equal(run.fresh.length,5);
    assert.equal(run.continuous.length,5);
    for(const [i,record] of run.fresh.entries()){
      assert.equal(record.at,run.continuous[i].at);
      assert.deepEqual(Object.keys(record.tests).sort(),ids);
      assert.ok(Object.values(record.tests).every(v=>v==='PASS'));
      assert.equal(record.log.length,5);
    }
  }
  assert.deepEqual(startup.continuous[3].prices,[0,0,0,0,0,0]);
  assert.equal(effective.continuous[3].at,startup.continuous[3].at);
  assert.ok(effective.continuous.every((v:{prices:number[];cards:boolean;orders:boolean})=>v.prices.length===6&&v.prices.every(x=>x>0)&&v.cards&&v.orders));
});

test('an unrelated already-failing case cannot silently disappear or turn into a skip',()=>{
  const before=rows({A:'pass',B:'fail'});
  for (const after of [rows({A:'pass'}),rows({A:'pass',B:'skip'})]) assert.equal(compareRepair(before,after,['A'])[0]?.id,'B');
});
