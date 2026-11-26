import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audit, readInputs } from '../benchmark.mjs'
import { rounded } from '../app/engine.js'

test('Appendix C · all 59 independently rounded rows and grand totals',()=>{
  const inputs=readInputs()
  const oracle=readFileSync(new URL('../fixtures/expected.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1)
    .map(line=>line.split(',').map(Number))
  const ids=Array.from({length:59},(_,i)=>i+1)
  assert.deepEqual(inputs.map(r=>r.id),ids)
  assert.deepEqual(oracle.map(r=>r[0]),ids)
  const result=audit(inputs)
  for(const [id,due,over] of oracle){
    const r=result.rows.find(r=>r.id===id)
    assert.deepEqual([rounded(r.due,100n),rounded(r.over,100n)],[due,over],
      'Sample '+id+' '+r.start+', '+r.days+' days, '+r.paid+' cents paid; compare independent whole-dollar rounding')
  }
  assert.deepEqual([result.count,result.paid,rounded(result.due),rounded(result.over),rounded(result.over,100n)],
    [57,9928400,4804870,5123530,51235])
  const reversed=audit([...inputs].reverse())
  assert.deepEqual([reversed.count,reversed.paid,reversed.due,reversed.over],[result.count,result.paid,result.due,result.over])
})
test('disposable change to sample 2 adds $30 due and removes $30 overpayment',()=>{
  const before=readInputs(), copy=structuredClone(before)
  assert.deepEqual([copy[1].id,copy[1].days,copy[1].paid],[2,6,90000])
  copy[1].days=7 // $900 / 30 × one extra day = $30.
  const a=audit(before), b=audit(copy)
  assert.deepEqual([rounded(b.due)-rounded(a.due),rounded(b.over)-rounded(a.over)],[3000,-3000])
})


test('disposable sample 30, one extra occupied day at $1,515 / 30',()=>{
  const original=readInputs(), copy=structuredClone(original)
  const row=copy.find(r=>r.id===30)
  assert.deepEqual([row.days,row.paid],[16,151500])
  row.days=17
  const before=audit(original), after=audit(copy)
  assert.deepEqual([rounded(after.due)-rounded(before.due),rounded(after.over)-rounded(before.over)],[5050,-5050])
  assert.deepEqual([rounded(after.due),rounded(after.over)],[4809920,5118480])
  assert.deepEqual(readInputs(),original)
})
