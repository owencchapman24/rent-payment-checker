import test from 'node:test'
import assert from 'node:assert/strict'
import { validate, review } from '../app/engine.js'
import { report, csvRows, status, applyImport } from '../app/io.js'
import { sample, template, excerptFor } from '../app/sample.js'

test('backup records require exact fields, primitive months, rules and charge types',()=>{
  for(const corrupt of [
    s=>{s.allocations[0].month=[s.allocations[0].month]},
    s=>{s.payments[0].month=[s.payments[0].month]},
    s=>{s.payments[0].kind=['base']},
    s=>{s.leases[0].terms[0].rule=['actual']},
    s=>{s.allocations[0].amount='400000'},
    s=>{s.allocations[0].extra=0},
    s=>{delete s.leases[0].terms[0].clause},
    s=>{s.payments[0]=null}
  ]){
    const invalid=sample();corrupt(invalid)
    assert.throws(()=>validate(JSON.parse(JSON.stringify(invalid))))
  }
})
test('a $4,000/$1,000 split reconciles to the original $5,000 or fails validation',()=>{
  const state=applyImport(sample(),template,'signing.csv')
  state.allocations.push({payment:'SIGN-5000',month:'2026-09',amount:400000},
    {payment:'SIGN-5000',month:'2026-08',amount:100000})
  const bad=structuredClone(state);bad.allocations.at(-2).month=['2026-09']
  assert.throws(()=>review(bad),/Allocation month/)
  const {rows,remaining}=review(state)
  assert.deepEqual(rows.flatMap(r=>r.evidence.filter(a=>a.p.id==='SIGN-5000').map(a=>[r.month,a.amount])),
    [['2026-08',100000],['2026-09',400000]])
  assert.equal(remaining.get('SIGN-5000'),0)
})
test('sample source follows the originating lease, including on backup roundtrip',()=>{
  const [market]=validate(JSON.parse(JSON.stringify(sample()))).leases
  assert.ok(excerptFor(market).length)
  const custom={...market,name:'Juniper Hall'}
  assert.deepEqual(excerptFor(custom),[])
  delete market.sourceRef
  assert.deepEqual(excerptFor(market),[])
})
test('post-lease excluded payment has a distinct status and evidence note',()=>{
  const state=applyImport(sample(),template.split('\r\n')[0]+'\r\nPOST,MARKET,2026-09-01,15.21,cam,','journal.csv')
  const result=review(state), row=result.rows.find(r=>r.lease.id==='MARKET' && r.month==='2026-09')
  assert.deepEqual([row.expected,row.variance,row.charges,status(row)],[null,null,1521,'Outside lease term'])
  const [,line]=csvRows(report([row],result.remaining))
  assert.match(line.fields[10],/outside lease dates/)
  assert.equal(JSON.parse(line.fields[13])[0].transaction_id,'POST')
})
test('spreadsheet-sensitive labels export as text; numeric variance and backup labels stay intact',()=>{
  for(const name of ['=1+1',' +Studio','-Annex','@Market','\tStudio','＝1+1']){
    const l={...sample().leases[0],name,id:name,title:name}
    const {rows,remaining}=review({version:1,leases:[l],payments:[],allocations:[]})
    const cells=csvRows(report(rows,remaining))[1].fields
    assert.deepEqual(cells.slice(0,3),Array(3).fill("'"+name))
    assert.equal(cells[7],'-10000.00')
    assert.equal(l.name,name)
  }
})
