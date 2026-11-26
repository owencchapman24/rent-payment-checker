import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { csvRows } from '../app/io.js'

const header='transaction_id,location_id,payment_date,amount,charge_type,service_month\r\n'
const empty={version:1,leases:[],payments:[],allocations:[]}
const studio='Larch, "North" Studio'
const sign='SIGN-REVIEW,ANNEX,2025-08-22,5000.00,base,'

function controls(page){
  const dialog=page.locator('dialog')
  const click=text=>page.getByRole('button',{name:text,exact:true}).click()
  const has=(locator,text)=>locator.filter({hasText:text}).waitFor()
  const close=()=>click('Close dialog')
  async function nav(text){
    await page.getByRole('navigation').getByRole('link',{name:text,exact:true}).click()
    await has(page.locator('nav a[aria-current]'),text)
  }
  async function download(text){
    const [download]=await Promise.all([page.waitForEvent('download'),click(text)])
    return readFile(await download.path(),'utf8')
  }
  async function backup(){await nav('Backup');return download('Download backup')}
  async function restore(value,expectedError){
    await nav('Backup')
    await page.locator('#backup-file').setInputFiles({name:'review.json',mimeType:'application/json',
      buffer:Buffer.from(typeof value==='string'?value:JSON.stringify(value))})
    if(expectedError){
      await has(page.locator('#notice'),expectedError)
      assert.equal(await dialog.isVisible(),false)
      return
    }
    await click('Restore backup');await dialog.waitFor({state:'hidden'})
  }
  async function select(month,location='',mode='all'){
    await nav('Review')
    await page.locator('#month-filter').selectOption(month)
    await page.locator('#location-filter').selectOption(location)
    await page.locator('#mode-filter').selectOption(mode)
  }
  async function exportRows(){
    const [columns,...rows]=csvRows(await download('Export report')).map(r=>r.fields)
    assert.equal(rows.length,await page.locator('.ledger tbody tr').count())
    return rows.map(vals=>Object.fromEntries(columns.map((k,i)=>[k,vals[i]])))
  }
  async function preview(rows,name='journal.csv'){
    await click('Import payments')
    await page.locator('#csv-file').setInputFiles({name,mimeType:'text/csv',buffer:Buffer.from(header+rows.join('\r\n'))})
    await page.locator('#preview h3').waitFor()
  }
  async function apply(){await click('Apply import');await dialog.waitFor({state:'hidden'})}
  async function create(id,name,title,start,end){
    await nav('Leases');await click('Add location and lease')
    const form=page.locator('#lease-form')
    for(const [key,val] of Object.entries({id,name,title,start,end}))await form.locator('[name='+key+']').fill(val)
    await click('Create lease');await has(dialog,'Confirmed rent terms')
  }
  async function term(start,end,rate,rule,clause){
    await click('Add term')
    const form=page.locator('#term-form')
    for(const [key,val] of Object.entries({start,end,clause}))await form.locator('[name='+key+']').fill(val)
    if(rate===0)await form.locator('[name=type]').selectOption('free')
    else await form.locator('[name=rate]').fill(String(rate))
    await form.locator('[name=rule]').selectOption(rule)
    await click('Confirm term');await has(dialog,'Confirmed rent terms')
  }
  async function openPayment(id){
    await nav('Payments')
    await page.locator('tbody tr').filter({has:page.getByText(id,{exact:true})}).getByRole('button').click()
  }
  async function line(index,month,amount){
    const row=page.locator('.allocation').nth(index)
    await row.locator('select').selectOption(month);await row.locator('input').fill(amount)
  }
  async function saveAlloc(){await click('Save allocations');await dialog.waitFor({state:'hidden'})}
  return {page,dialog,click,has,close,nav,backup,restore,select,exportRows,preview,apply,create,term,openPayment,line,saveAlloc}
}

// Drive only the public UI. Mutate copies of downloaded backups to exercise the restore boundary.
export async function reviewChecks(browser,url){
  const context=await browser.newContext({acceptDownloads:true})
  try{
    const page=await context.newPage(),a=controls(page)
    page.setDefaultTimeout(6500)
    await page.goto(url)
    const initial=await a.backup()
    await a.select('2026-07','','review')
    const offsets=await a.exportRows()
    assert.deepEqual(offsets.map(r=>r.variance).sort(),['-500.00','500.00'])
    assert.match(offsets.find(r=>r.location_id==='MARKET').confirmed_terms,/Amendment 1/)
    await a.select('2026-06','MILL');const [june]=await a.exportRows()
    assert.deepEqual(JSON.parse(june.payment_allocations).map(p=>p.allocated),['2000.00','3000.00'])
    await a.select('2026-08','MARKET');await a.click('Market Street')
    await a.has(a.dialog,'Explicit free rent');await a.has(a.dialog,'$300.00');await a.has(a.dialog,'Maintenance / CAM');await a.close()
    await a.nav('Payments')
    for(const [rows,error] of [[[sign,'BAD,ANNEX,2025-02-29,10.00,base,'],'Row 3'],
      [['A,ANNEX,2025-08-22,1.01,base,','B,ANNEX,2025-08-22,2.02,base,','C,ANNEX,2025-08-22,invalid,base,'],'Row 4']]){
      await a.preview(rows);await a.has(page.locator('#preview'),error)
      assert.ok(await page.getByRole('button',{name:'Apply import'}).isDisabled())
      await a.close();await page.reload();assert.equal(await a.backup(),initial);await a.nav('Payments')
    }
    await a.preview([sign],'signing.csv');await a.apply();await a.select('','ANNEX','review')
    const pending=await a.exportRows()
    assert.equal(pending.length,13);assert.ok(pending.every(r=>r.location_unallocated==='5000.00' && r.review_note.includes('Provisional')))
    await a.openPayment('SIGN-REVIEW');await a.line(0,'2026-09','5000');await a.saveAlloc()
    await a.select('','ANNEX');const covered=await a.exportRows()
    assert.equal(covered.length,13);assert.ok(covered.every(r=>r.status==='Balanced'))
    const receipts=covered.flatMap(r=>JSON.parse(r.payment_allocations)).filter(p=>p.transaction_id==='SIGN-REVIEW')
    assert.deepEqual(receipts.map(p=>[p.service_month,p.payment_date,p.source_row]),[['2026-09','2025-08-22',2]])
    await a.openPayment('SIGN-REVIEW');await a.click('Add service month')
    await a.line(1,'2026-09','0.01');await a.click('Save allocations');await a.has(page.locator('#dialog-error'),'Duplicate service month')
    await a.line(1,'2026-08','0.01');await a.click('Save allocations');await a.has(page.locator('#dialog-error'),'exceed')
    await a.line(0,'2026-09','4500');await a.line(1,'2026-08','500');await a.saveAlloc()
    await a.openPayment('SIGN-REVIEW');await a.line(0,'2026-09','4000');await a.line(1,'2026-08','1000');await a.saveAlloc()
    await page.reload();await a.preview([sign],'renamed.csv');await a.has(page.locator('#preview'),'0 new');await a.apply()
    const split=await a.backup(),good=JSON.parse(split)
    assert.deepEqual(good.allocations.filter(v=>v.payment==='SIGN-REVIEW').map(v=>v.amount),[400000,100000])
    assert.deepEqual(good.payments.filter(v=>v.id==='SIGN-REVIEW').map(v=>[v.amount,v.month,v.date,v.source,v.row]),[[500000,'','2025-08-22','signing.csv',2]])
    const invalid=structuredClone(good);invalid.allocations.find(v=>v.payment==='SIGN-REVIEW').month=['2026-09']
    await a.restore(invalid,'Allocation month');await a.restore('{',/JSON|property|Unexpected/i)
    const dangling=structuredClone(good);dangling.allocations[0].payment='absent'
    await a.restore(dangling,'Allocate a base-rent payment')
    await page.reload();assert.equal(await a.backup(),split)
    await a.select('2026-09','ANNEX');await a.click('Harbor Annex');await a.has(a.dialog,'$4,000.00 allocated');await a.close()
    const [sept]=await a.exportRows()
    assert.deepEqual([sept.allocated_base,sept.variance,sept.location_unallocated],['4000.00','-1000.00','0.00'])
    console.log('PASS original split survived malformed, dangling and invalid-JSON restores; cash reconciled after reload')
    await a.create('LARCH',studio,'Unit, "Birch"','2024-02-15','2024-04-15')
    await a.term('2024-02-15','2024-02-29',2900,'actual','Feb, "Leap"')
    await a.term('2024-03-01','2024-03-15',3100,'fixed30','March A')
    await a.term('2024-03-17','2024-03-31',6200,'actual','March B')
    await a.term('2024-04-01','2024-04-15',1000.05,'fixed30','April half cent');await a.close()
    await a.select('2024-02','LARCH');assert.equal((await a.exportRows())[0].expected_base,'1500.00')
    await a.select('2024-04','LARCH');assert.equal((await a.exportRows())[0].expected_base,'500.03')
    await a.select('2024-03','LARCH');const [gap]=await a.exportRows()
    assert.deepEqual([gap.status,gap.expected_base,gap.variance],['Missing terms','',''])
    await a.click(studio);await a.click('Open lease');await a.term('2024-03-16','2024-03-16',0,'actual','March waiver');await a.close()
    await a.preview(['"Paper, ""Blue""",LARCH,2024-03-11,4500.00,base,2024-03','Tax-A,LARCH,2024-03-05,12.35,tax,',
      'CAM-A,LARCH,2024-03-09,0.10,cam,','Share-A,LARCH,2024-03-10,13.27,percentage,2024-03','Other-A,LARCH,2024-03-12,0.29,other,',
      'Late-CAM,LARCH,2024-05-01,15.21,cam,','Reserve,LARCH,2024-02-15,0.01,base,'],'March, journal.csv')
    await a.apply();await a.select('2024-03','LARCH','review');const [march]=await a.exportRows()
    assert.deepEqual([march.location,march.expected_base,march.excluded_charges,march.location_unallocated],[studio,'4500.00','26.01','0.01'])
    assert.equal(JSON.parse(march.confirmed_terms).length,3)
    const payment=JSON.parse(march.payment_allocations)[0]
    assert.deepEqual([payment.transaction_id,payment.source_file,payment.source_row],['Paper, "Blue"','March, journal.csv',2])
    await a.select('2024-05','LARCH','review');await a.click(studio)
    await a.has(a.dialog,'outside the lease dates');await a.has(a.dialog,'$15.21')
    assert.doesNotMatch(await a.dialog.innerText(),/missing terms/i);await a.close()
    const [late]=await a.exportRows();assert.deepEqual([late.status,late.expected_base,late.variance,late.excluded_charges],['Outside lease term','','','15.21'])
    assert.match(late.review_note,/outside lease dates/);assert.equal(JSON.parse(late.excluded_rows)[0].transaction_id,'Late-CAM')
    const populated=await a.backup()
    await a.restore(initial);await a.nav('Review')
    assert.equal(await page.locator('#location-filter').inputValue(),'');assert.equal(await page.locator('#month-filter').inputValue(),'2026-09')
    await a.has(page.locator('tbody'),'Harbor Annex')
    assert.match(await page.locator('tbody').innerText(),/5,000\.00/)
    const [shortfall]=await a.exportRows()
    assert.deepEqual([shortfall.location_id,shortfall.service_month,shortfall.allocated_base,shortfall.variance],['ANNEX','2026-09','0.00','-5000.00'])
    await a.restore(populated);await page.reload();assert.equal(await a.backup(),populated)
    console.log('PASS restored filters expose and export the $5,000 shortfall; excluded May CAM retains its source and correct reason')
    const other=await context.newPage(),b=controls(other)
    await other.goto(url);await b.select('2024-03','LARCH')
    await a.openPayment('Reserve');await a.line(0,'2024-03','0.01');await a.saveAlloc()
    const [current]=await b.exportRows()
    await b.has(other.locator('tbody'),'+$0.01')
    assert.deepEqual([current.allocated_base,current.variance,current.location_unallocated],['4500.01','0.01','0.00'])
    await a.nav('Payments')
    await a.preview(['CONCURRENT-A,LARCH,2024-03-01,1.00,base,2024-03'])
    await b.preview(['CONCURRENT-B,LARCH,2024-03-01,2.00,base,2024-03'])
    await Promise.all([a.click('Apply import'),b.click('Apply import')])
    await Promise.race([a.has(page.locator('#dialog-error'),'changed in another tab'),
      b.has(other.locator('#dialog-error'),'changed in another tab')])
    const loser=(await page.locator('#dialog-error').textContent()).includes('changed in another tab')?a:b
    const winningId=loser===a?'CONCURRENT-B':'CONCURRENT-A'
    await loser.close()
    const committed=JSON.parse(await loser.backup())
    assert.deepEqual(committed.payments.filter(p=>p.id.startsWith('CONCURRENT')).map(p=>p.id),[winningId])
    const retry=loser===a?'CONCURRENT-A,LARCH,2024-03-01,1.00':'CONCURRENT-B,LARCH,2024-03-01,2.00'
    await loser.nav('Payments');await loser.preview([retry+',base,2024-03']);await loser.apply()
    assert.equal(JSON.parse(await loser.backup()).payments.filter(p=>p.id.startsWith('CONCURRENT')).length,2)
    await other.close()
    console.log('PASS second tab exported current penny and matching screen; concurrent saves preserved winner and retry')
    await a.restore(empty);await a.create('MARKET','Juniper Hall','June lease','2024-06-10','2024-06-10')
    await a.has(a.dialog,'No confirmed terms');assert.equal(await a.dialog.locator('.sample-source').count(),0);await a.close()
    await a.create('@Annex','+Studio','=1+1','2024-06-01','2024-06-30');await a.term('2024-06-01','2024-06-30',100,'actual','Clause 1');await a.close()
    await a.select('2024-06','@Annex');const [label]=await a.exportRows()
    assert.deepEqual([label.location_id,label.location,label.lease,label.variance],["'@Annex","'+Studio","'=1+1",'-100.00'])
    assert.equal(JSON.parse(await a.backup()).leases.at(-1).title,'=1+1')
    console.log('PASS unrelated MARKET has no sample evidence; spreadsheet-sensitive labels export as text')
  }finally{await context.close()}
}

export async function signingDemoChecks(browser,url){
  const context=await browser.newContext({acceptDownloads:true})
  try{
    const page=await context.newPage(),other=await context.newPage()
    const a=controls(page),b=controls(other)
    context.setDefaultTimeout(6500)
    await Promise.all([page.goto(url),other.goto(url)])
    const original=await a.backup()
    assert.equal(JSON.parse(original).payments.length,19)
    assert.ok(!JSON.parse(original).payments.some(p=>p.id==='SIGN-5000'))

    await a.select('2026-07')
    const july=await a.exportRows()
    assert.equal(july.length,3)
    for(const [id,due,paid,variance,clause,row] of [
      ['MARKET','9500.00','10000.00','500.00','Amendment 1 §2',3],
      ['MILL','5000.00','4500.00','-500.00','§5',7],
      ['ANNEX','5000.00','5000.00','0.00','§3; advance in §3.2',19]
    ]){
      const r=july.find(r=>r.location_id===id)
      assert.deepEqual([r.expected_base,r.allocated_base,r.variance],[due,paid,variance])
      assert.deepEqual(JSON.parse(r.confirmed_terms).map(t=>t.clause),[clause])
      assert.deepEqual(JSON.parse(r.payment_allocations).map(p=>[p.transaction_id,p.payment_date,p.source_file,p.source_row,p.allocated]),
        [[id+'-2026-07','2026-07-01','sample-journal.csv',row,paid]])
    }
    const importAction='Import sample signing payment'
    const openSeptember=async ui=>{
      await ui.select('2026-09','ANNEX');await ui.click('Harbor Annex')
    }
    const openPreview=async ui=>{
      await ui.click(importAction);await ui.has(ui.page.locator('#preview'),'1 new')
      assert.equal(await ui.page.locator('#preview .entry').count(),1)
      await ui.has(ui.page.locator('#preview'),'Paid 2025-08-22')
      await ui.has(ui.page.locator('#preview'),'sample-payments.csv · row 2')
      await ui.has(ui.page.locator('#preview'),'Unallocated')
    }
    await openSeptember(a)
    await a.has(a.dialog,'has not been imported')
    assert.deepEqual(await a.dialog.locator('.metricline strong').allTextContents(),['$5,000.00','$0.00','−$5,000.00'])
    await openPreview(a);assert.equal(await b.backup(),original)
    await a.close();assert.equal(await a.backup(),original)
    await openSeptember(a);await openPreview(a)
    await openSeptember(b);await openPreview(b)
    const buttons=await Promise.all([page,other].map(p=>p.getByRole('button',{name:'Apply import'}).elementHandle()))
    const clicks=await Promise.allSettled(buttons.map(button=>button.click()))
    assert.ok(clicks.some(click=>click.status==='fulfilled'))
    // If the winning save already refreshed the other tab, its preview button is gone.
    for(const click of clicks)if(click.status==='rejected')assert.match(click.reason.message,/not attached|detached/i)
    for(const ui of [a,b]){
      await ui.has(ui.dialog,'$5,000.00 of the signing payment is unallocated')
      await ui.has(ui.dialog,'Paid 2025-08-22')
      assert.equal(await ui.page.locator('#dialog-error').innerText(),'')
      assert.equal(await ui.dialog.getByRole('button',{name:importAction}).count(),0)
      assert.deepEqual(await ui.dialog.locator('.metricline strong').allTextContents(),['$5,000.00','$0.00','−$5,000.00'])
    }
    await a.click('Allocate payment')
    assert.equal(await page.locator('.allocation select').inputValue(),'')
    await a.close()
    const imported=JSON.parse(await a.backup())
    assert.deepEqual(imported.payments.slice(0,19),JSON.parse(original).payments)
    assert.deepEqual(imported.payments.slice(19),[{id:'SIGN-5000',location:'ANNEX',date:'2025-08-22',amount:500000,
      kind:'base',month:'',source:'sample-payments.csv',row:2}])
    assert.deepEqual(imported.allocations,JSON.parse(original).allocations)
    await page.reload();await openSeptember(a);await a.click('Allocate payment')
    await a.line(0,'2026-08','1200');await a.saveAlloc();await a.click('Harbor Annex')
    for(const ui of [a,b]){
      await ui.has(ui.dialog,'$1,200.00 allocated to August 2026')
      await ui.has(ui.dialog,'$3,800.00 of the signing payment is unallocated')
    }
    await a.click('Allocate payment');await a.line(0,'2026-08','5000');await a.saveAlloc();await a.click('Harbor Annex')
    await a.has(a.dialog,'$5,000.00 allocated to August 2026');await a.click('Inspect allocation')
    await a.line(0,'2026-09','5000');await a.saveAlloc()
    await page.reload();await openSeptember(a)
    for(const ui of [a,b]){
      await ui.has(ui.dialog,'$5,000.00 allocated to September 2026')
      assert.equal(await ui.dialog.getByText('SIGN-5000',{exact:true}).count(),1)
      assert.deepEqual(await ui.dialog.locator('.metricline strong').allTextContents(),['$5,000.00','$5,000.00','$0.00'])
    }
    await a.close();await a.select('','ANNEX')
    const counted=(await a.exportRows()).flatMap(r=>JSON.parse(r.payment_allocations)).filter(p=>p.transaction_id==='SIGN-5000')
    assert.deepEqual(counted.map(p=>[p.service_month,p.payment_date,p.allocated,p.source_row]),[['2026-09','2025-08-22','5000.00',2]])
    const final=JSON.parse(await a.backup())
    assert.deepEqual(final.payments,imported.payments)
    assert.deepEqual(final.allocations.filter(v=>v.payment==='SIGN-5000'),[{payment:'SIGN-5000',month:'2026-09',amount:500000}])

    // Replace the sample while a competing tab has its sample preview open.
    await a.restore(original);await b.has(b.dialog,'has not been imported');await openPreview(b)
    const real=JSON.parse(original)
    const lease=real.leases.find(l=>l.id==='ANNEX')
    delete lease.sourceRef
    await a.restore(real)
    await b.dialog.waitFor({state:'hidden'});await openSeptember(a)
    assert.equal(await a.dialog.getByText('Sample signing payment',{exact:true}).count(),0)
    assert.equal(await a.dialog.getByRole('button',{name:importAction}).count(),0)
    await a.close();await a.restore(empty)
    await a.create('ANNEX','Real Annex','Office lease','2025-09-01','2026-09-30');await a.close()
    await a.select('2026-09','ANNEX');await a.click('Real Annex')
    assert.equal(await a.dialog.getByRole('button',{name:importAction}).count(),0)
    console.log('PASS month-13 demo: preview/cancel, competing previews, explicit import and month selection, partial and elsewhere assignments, one trace after reload, restored and reused IDs')
    console.log('PASS July export: all three amounts, variances, clauses and original journal rows')
  }finally{await context.close()}
}
