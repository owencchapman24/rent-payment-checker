import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { csvRows } from '../app/io.js'

import { reviewChecks, signingDemoChecks } from './review-browser.mjs'

const liveURL=process.env.RENT_LEDGER_URL
const server=liveURL?null:spawn(process.execPath,['server.mjs','--dist'],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','inherit']})
let browser
try{
  const url=liveURL || String((await once(server.stdout,'data'))[0]).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  const edge=[process.env.EDGE_PATH,join(process.env['ProgramFiles(x86)']||'','Microsoft/Edge/Application/msedge.exe'),
    join(process.env.ProgramFiles||'','Microsoft/Edge/Application/msedge.exe')].find(p=>p && existsSync(p))
  browser=await chromium.launch({executablePath:edge,headless:true})
  const ctx=await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true})
  const page=await ctx.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(6000)
  const shotDir=resolve(process.env.SCREENSHOT_DIR || 'test-results')
  await mkdir(shotDir,{recursive:true})
  const button=name=>page.getByRole('button',{name,exact:true})
  const click=name=>button(name).click()
  const nav=async name=>{await page.getByRole('navigation').getByRole('link',{name,exact:true}).click();await page.locator('nav a[aria-current]').filter({hasText:name}).waitFor()}
  const close=()=>click('Close dialog')
  const check=async(loc,expected)=>loc.filter({hasText:expected}).waitFor({state:'visible'})
  const dialog=page.locator('dialog')
  async function downloaded(name){
    const [d]=await Promise.all([page.waitForEvent('download'),click(name)])
    return readFile(await d.path(),'utf8')
  }
  const upload=async(selector,name,text,type)=>page.locator(selector).setInputFiles({name,mimeType:type,buffer:Buffer.from(text)})
  await page.goto(url)
  await check(page.locator('.stat').first(),'$0.00')
  await check(page.getByRole('row').filter({hasText:'Market Street'}),'+$500.00')
  await check(page.getByRole('row').filter({hasText:'Mill House'}),'−$500.00')
  await page.screenshot({path:join(shotDir,'offsetting-exceptions.png'),fullPage:true})
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await check(page.getByRole('row').filter({hasText:'Mill House'}),'Underpaid')
  await page.screenshot({path:join(shotDir,'phone-review.png'),fullPage:true})
  await page.setViewportSize({width:1440,height:960})
  await click('Market Street')
  for(const text of ['Amendment 1 §2','$9,500.00','MARKET-2026-07','sample-journal.csv · row 3','+$500.00'])await check(dialog,text)
  await click('Open lease');await check(dialog,'Fictional lease excerpt')
  await button('Review or edit term').nth(1).click()
  await click('Confirm term');await check(dialog,'Confirmed rent terms');await close()
  console.log('PASS desktop + phone review, offsetting exceptions, clause and payment trace, term confirmation')
  await click('Import payments')
  const template=await downloaded('Download sample CSV template')
  const invalid=template.trimEnd()+'\r\nBAD,UNKNOWN,2025-08-22,100.00,base,\r\n'
  await upload('#csv-file','bad.csv',invalid,'text/csv')
  await check(page.locator('#preview'),'Row 3 · Unknown location')
  assert.ok(await button('Apply import').isDisabled());await close()
  for(const repeat of [false,true]){
    await click('Import payments');await upload('#csv-file','sample-payments.csv',template,'text/csv')
    await check(page.locator('#preview'),repeat?'0 new · 1 already imported':'1 new · 0 already imported')
    await click('Apply import');await dialog.waitFor({state:'hidden'})
  }
  await nav('Payments')
  const prepay=()=>page.getByRole('row').filter({hasText:'SIGN-5000'})
  assert.equal(await prepay().count(),1)
  await prepay().getByRole('button').click()
  await dialog.getByRole('combobox',{name:'Service month',exact:true}).selectOption('2026-08')
  await click('Save allocations');await dialog.waitFor({state:'hidden'})
  await prepay().getByRole('button').click()
  await dialog.getByRole('combobox',{name:'Service month',exact:true}).selectOption('2026-09')
  await click('Add service month')
  await dialog.getByRole('combobox',{name:'Service month',exact:true}).nth(1).selectOption('2026-08')
  await dialog.getByLabel('Allocated amount ($)',{exact:true}).nth(1).fill('5000')
  await click('Save allocations');await check(page.locator('#dialog-error'),'exceed')
  await button('Remove').nth(1).click()
  await click('Save allocations');await dialog.waitFor({state:'hidden'})
  await page.reload();await prepay().getByRole('button').click()
  assert.equal(await dialog.getByRole('combobox',{name:'Service month',exact:true}).inputValue(),'2026-09')
  await close();await nav('Review')
  await page.locator('#month-filter').selectOption('2026-09');await click('Harbor Annex')
  for(const text of ['Balanced','§3.2','Paid 2025-08-22','sample-payments.csv · row 2','$5,000.00 allocated to September 2026'])await check(dialog,text)
  await page.screenshot({path:join(shotDir,'month-13-prepayment.png')})
  await close()
  console.log('PASS rejected batch atomic, identical import skipped, over-allocation rejected, correction survived reload')
  await nav('Backup');const backup=await downloaded('Download backup')
  const parsed=JSON.parse(backup)
  assert.equal(parsed.payments.filter(p=>p.id==='SIGN-5000').length,1)
  assert.deepEqual(parsed.allocations.filter(a=>a.payment==='SIGN-5000'),[{payment:'SIGN-5000',month:'2026-09',amount:500000}])
  await nav('Payments');await prepay().getByRole('button').click();await click('Remove');await click('Save allocations')
  await dialog.waitFor({state:'hidden'});await check(prepay(),'Allocate $5,000.00')
  await nav('Backup');await upload('#backup-file','saved.json',backup,'application/json')
  await click('Restore backup');await dialog.waitFor({state:'hidden'})
  assert.deepEqual(JSON.parse(await downloaded('Download backup')),parsed)
  await nav('Review');await page.locator('#month-filter').selectOption('')
  const downloadedReport=await downloaded('Export report')
  await writeFile(join(shotDir,'rent-review.csv'),downloadedReport)
  const exported=csvRows(downloadedReport).map(r=>r.fields)
  const header=exported.shift()
  const onscreen=await page.locator('tbody tr').allTextContents()
  assert.equal(exported.length,onscreen.length)
  const normalized=v=>v.normalize('NFKC').replaceAll('−','-').replace(/[$,+]/g,'').trim()
  for(let i=0;i<exported.length;i++){
    const r=Object.fromEntries(header.map((k,j)=>[k,exported[i][j]]))
    const cells=await page.locator('tbody tr').nth(i).locator('td').allTextContents()
    assert.ok(cells[0].includes(r.location))
    assert.ok(cells[1].includes(r.status))
    assert.deepEqual(cells.slice(2).map(normalized),[r.expected_base,r.allocated_base,r.variance,r.excluded_charges])
    if(r.location_id==='ANNEX'&&r.service_month==='2026-09'){
      const [a]=JSON.parse(r.payment_allocations)
      assert.deepEqual([a.transaction_id,a.payment_date,a.service_month,a.allocated,a.source_row],['SIGN-5000','2025-08-22','2026-09','5000.00',2])
      assert.equal(JSON.parse(r.confirmed_terms)[0].monthly_rate,'5000.00')
    }
  }
  console.log('PASS portable restore matched pre-change backup, all '+exported.length+' screen rows agreed with downloaded evidence report')
  // Recreate the reviewer’s split-clause defect through the term-entry UI in two months.
  await nav('Leases');await click('Add location and lease')
  for(const [label,value] of Object.entries({'Location ID':'SPLIT','Location name':'Split regression','Lease title':'Fixed-30 test','Lease start':'2025-07-01','Lease end':'2026-02-28'}))
    await dialog.getByLabel(label,{exact:true}).fill(value)
  await click('Create lease');await check(dialog,'No confirmed terms')
  for(const [start,end,clause] of [['2025-07-01','2025-07-15','J1'],['2025-07-16','2025-07-31','J2'],['2026-02-01','2026-02-14','F1'],['2026-02-15','2026-02-28','F2']]){
    await click('Add term');await dialog.getByLabel('Effective from').fill(start);await dialog.getByLabel('Effective through').fill(end)
    await dialog.getByLabel('Monthly base rent ($)',{exact:true}).fill('3000')
    await dialog.getByLabel('Proration rule').selectOption('fixed30')
    await dialog.getByLabel('Clause reference').fill(clause);await click('Confirm term');await check(dialog,clause)
  }
  await close();await nav('Review');await page.locator('#location-filter').selectOption('SPLIT')
  for(const m of ['2025-07','2026-02']){
    await page.locator('#month-filter').selectOption(m)
    assert.equal(await page.locator('tbody td').nth(2).innerText(),'$3,000.00')
    await click('Split regression');assert.equal(await dialog.locator('.entry').count(),2);await close()
  }
  await page.locator('#month-filter').selectOption('2025-08')
  await check(page.locator('tbody'),'Missing terms')
  assert.deepEqual(errors,[])
  console.log('PASS split-clause July and February each show $3,000, uncovered August stays unresolved')
  await reviewChecks(browser,url)
  await signingDemoChecks(browser,url)
  console.log('Edge '+browser.version()+' · screenshots: '+shotDir)
}finally{
  try{if(browser)await browser.close()}finally{server?.kill()}
}
