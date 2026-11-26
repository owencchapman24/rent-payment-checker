import test from 'node:test'
import assert from 'node:assert/strict'
import { review, replaceAllocations, validate, toCents } from '../app/engine.js'

const term = (start,end,rate,clause='§4') => ({ start,end,rate:toCents(rate),clause,type: rate ? 'fixed':'free', rule:'actual' })
const lease = (terms, id='A') => ({id,name:'Location '+id,title:'Unit lease',start:terms[0].start,end:terms.at(-1).end,terms:structuredClone(terms)})
const payment = (id,amount,month,options={}) => ({id,amount:toCents(amount),date:'2025-06-01',location:'A',
  kind:'base',month,row:2,source:'journal.csv',...options})
const state = (leases,payments) => ({version:1,leases,payments,allocations:payments.filter(p=>p.month && p.kind==='base')
  .map(p=>({payment:p.id,month:p.month,amount:p.amount}))})
const variance = s => review(s).rows.map(r=>r.variance)
const june = term('2025-06-01','2025-06-30',10000)
const july = term('2025-07-01','2025-07-31',9500)
const a = state([lease([june,july])],[payment('JUN',10000,'2025-06'),payment('JUL',10000,'2025-07')])

test('A · dated rent reduction leaves only July over by $500',()=>assert.deepEqual(variance(a),[0,50000]))
test('B · waived rent preserves excluded CAM',()=>{
  const r=review(state([lease([term('2025-08-01','2025-08-31',0)])],[payment('CAM',300,'2025-08',{kind:'cam'})])).rows[0]
  assert.deepEqual([r.expected,r.variance,r.charges,r.excluded[0].id],[0,0,30000,'CAM'])
})
test('C · signing payment covers month 13 once',()=>{
  const s=state([lease([term('2025-06-01','2026-06-30',5000)])],[payment('ADV',5000,'')])
  const corrected=replaceAllocations(s,'ADV',[{amount:500000,month:'2026-06'}])
  const {rows,remaining}=review(corrected)
  assert.deepEqual([rows[0].allocated,rows[12].variance,rows[12].evidence[0].p.date,remaining.get('ADV')],[0,0,'2025-06-01',0])
  assert.deepEqual(s.payments,corrected.payments)
})
test('D · split receipts retain both source rows',()=>{
  const r=review(state([lease([term('2025-06-01','2025-06-30',5000)])],[payment('1',2000,'2025-06'),payment('2',3000,'2025-06',{row:3})])).rows[0]
  assert.deepEqual([r.variance,r.evidence.map(x=>x.p.row)],[0,[2,3]])
})
test('E · offsetting exceptions survive a zero portfolio net',()=>{
  const s=state([lease([june]),lease([june],'B')],[payment('1',10500,'2025-06'),payment('2',9500,'2025-06',{location:'B'})])
  assert.deepEqual(variance(s),[50000,-50000])
})
test('F · unresolved cash marks only the affected location',()=>{
  const r=review(state([lease([june]),lease([june],'B')],[payment('?',5000,'')])).rows
  assert.deepEqual(r.map(x=>[x.allocated,x.unresolved,x.pending.length]),[[0,500000,1],[0,0,0]])
})
test('year boundary rate change',()=>{
  const s=state([lease([term('2025-12-01','2025-12-31',7500),term('2026-01-01','2026-01-31',8000)])],[])
  assert.deepEqual(variance(s),[-750000,-800000])
})
test('leap February partial first month counts Feb 29',()=>{
  const s=state([lease([term('2024-02-15','2024-02-29',2900)])],[])
  assert.equal(variance(s)[0],-150000)
})
test('overlaps rejected, gap unresolved, explicit zero distinguishable',()=>{
  assert.throws(()=>validate(state([lease([june,june])],[])),/Overlapping/)
  const s=state([lease([june,july])],[])
  s.leases[0].terms[1].start='2025-07-02'
  assert.deepEqual(variance(s),[-1000000,null])
})
test('one payment split and corrected across months, cash reconciles',()=>{
  const s=state([lease([june,july])],[payment('PRE',19500,'')])
  const split=replaceAllocations(s,'PRE',[{month:'2025-06',amount:1000000},{month:'2025-07',amount:950000}])
  assert.deepEqual(variance(split),[0,0])
  const partial=review(replaceAllocations(split,'PRE',[{month:'2025-07',amount:950000}]))
  assert.equal(partial.remaining.get('PRE')+partial.rows.reduce((sum,r)=>sum+r.allocated,0),1950000)
  assert.equal(partial.rows[0].allocated,0)
})
test('excess and duplicate allocations rejected atomically',()=>{
  assert.throws(()=>replaceAllocations(a,'JUN',[{month:'2025-07',amount:1000001}]),/exceed/)
  assert.throws(()=>validate({...a,allocations:[...a.allocations,a.allocations[0]]}),/Duplicate/)
  assert.deepEqual(variance(a),[0,50000])
})
test('reversing input order preserves calculations and source ordering',()=>{
  const reverse={...a,leases:a.leases.map(l=>({...l,terms:[...l.terms].reverse()})),payments:[...a.payments].reverse(),allocations:[...a.allocations].reverse()}
  const project=s=>review(s).rows.map(({lease,...r})=>({location:lease.id,...r}))
  assert.deepEqual(project(a),project(reverse))
})


for (const [month,end,split] of [['2025-07','31','15'],['2026-02','28','14']]) {
  test('fixed-30 unchanged monthly rate survives clause change in '+month,()=>{
    const first={...term(month+'-01',month+'-'+split,3000,'§1'),rule:'fixed30'}
    const second={...term(month+'-'+(Number(split)+1),month+'-'+end,3000,'§2'),rule:'fixed30'}
    const row=review(state([lease([first,second])],[])).rows[0]
    assert.equal(row.expected,300000)
    assert.deepEqual(row.terms.map(t=>t.clause),['§1','§2'])
  })
}
