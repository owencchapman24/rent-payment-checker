import test from 'node:test'
import assert from 'node:assert/strict'
import { applyImport, previewImport } from '../app/io.js'
import { sample, template } from '../app/sample.js'
import { replaceAllocations } from '../app/engine.js'

test('invalid final row rejects all changes with its source line',()=>{
  const s=sample(), before=structuredClone(s)
  for(const row of ['B,ANNEX,2026-07-01,1.005,base,','B,,2026-07-01,1.00,base,',
    'B,UNKNOWN,2026-07-01,1.00,base,','SIGN-5000,ANNEX,2026-07-01,1.00,base,',
    'B,ANNEX,,1.00,base,','B,ANNEX,2026-07-01,,base,']){
    const csv=template+row+'\r\n'
    assert.match(previewImport(s,csv,'x.csv').errors[0],/Row 3/)
    assert.throws(()=>applyImport(s,csv,'x.csv'),/Row 3/)
    assert.deepEqual(s,before)
  }
})
test('repeat import preserves allocation corrections and original source',()=>{
  const s=applyImport(sample(),template,'source.csv')
  const assigned=replaceAllocations(s,'SIGN-5000',[{month:'2026-09',amount:500000}])
  assert.deepEqual(applyImport(assigned,template,'copy.csv'),assigned)
  assert.throws(()=>applyImport(assigned,template.replace('5000.00','5100.00'),'copy.csv'),/Conflicting/)
})
