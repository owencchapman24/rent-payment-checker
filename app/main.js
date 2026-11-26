import { validate, review, replaceAllocations, months, kinds, rules, decimal, toCents } from './engine.js'
import { applyImport, previewImport, report, status } from './io.js'
import { sample, template, excerptFor, signingMonth } from './sample.js'

const $=s=>document.querySelector(s)
const KEY='rent-ledger.workspace.v1'
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const money=c=>c===null?'—':(c<0?'−':'')+'$'+decimal(Math.abs(c)).replace(/\B(?=(\d{3})+\.)/g,',')
const signed=c=>c>0?'+'+money(c):money(c)
const period=m=>new Date(m+'-15T00:00:00Z').toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})
const option=(value,name,chosen)=>`<option value="${esc(value)}" ${value===chosen?'selected':''}>${esc(name)}</option>`
const action=(act,label,id='',cls='')=>`<button type="button" class="${cls}" data-act="${act}" data-id="${esc(id)}">${esc(label)}</button>`
const primary=(label)=>`<button type="submit" class="primary">${esc(label)}</button>`
const tab=()=>['leases','payments','backup'].includes(location.hash.slice(1))?location.hash.slice(1):'review'
let state,stored,result,visible=[],periodFilter='2026-07',locationFilter='',mode='all',draftFile,restoreCandidate
const signingFile={name:'sample-payments.csv',text:template}
let signingView=''
let noticeTimer
function notice(msg){$('#notice').textContent=msg;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').textContent='',5500)}
function showDialog(title,html){
  signingView=''
  $('#dialog-title').textContent=title;$('#dialog-body').innerHTML=html;$('#dialog-error').textContent=''
  if(!$('#dialog').open) $('#dialog').showModal()
}
const close=()=>$('#dialog').close()
$('#close').onclick=close
function download(filename,data,type){
  const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a')
  a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
// Open forms retain the snapshot they were reviewed against.
function refreshStored(){
  const current=localStorage.getItem(KEY)
  if(current===stored) return
  const next=validate(current===null?sample():JSON.parse(current))
  state=next;stored=current;render()
}
function syncIdle(){
  const open=$('#dialog').open
  if(!state || (open && !signingView)) return
  try {
    if(localStorage.getItem(KEY)===stored)return
    refreshStored()
    if(open) refreshSigningView()
  } catch(error) { handleError(error) }
}
window.addEventListener('storage',e=>{if(e.key===KEY || e.key===null)syncIdle()})
$('#dialog').addEventListener('close',syncIdle)
async function save(next,base=stored){
  const calculated=review(next)
  const write=()=>{
    if(localStorage.getItem(KEY)!==base)throw Error('The workspace changed in another tab. Reload before saving.')
    const json=JSON.stringify(next)
    localStorage.setItem(KEY,json);stored=json;state=next;render(calculated)
  }
  return navigator.locks.request(KEY,write)
}
// Reconcile the screen and download under the same lock as writes.
function exportCurrent(backup){
  return navigator.locks.request(KEY,{mode:'shared'},()=>{
    refreshStored()
    if(backup) download('rent-ledger-backup.json',JSON.stringify(state,null,2),'application/json')
    else download('rent-review.csv',report(visible,result.remaining),'text/csv;charset=utf-8')
  })
}
const leaseBy=id=>state.leases.find(l=>l.id===id)
const payBy=id=>state.payments.find(p=>p.id===id)
const badge=r=>`<span class="pill ${r.variance>0?'over':r.variance<0?'under':r.expected===null?'missing':''}">${status(r)}</span>`
const hero=(title,buttons='')=>`<div class="hero"><div><p class="eyebrow">${state.leases.some(l=>excerptFor(l).length)?'Fictional commercial example':'Lease workspace'}</p><h1>${title}</h1></div><div class="actions">${buttons}</div></div>`
const empty=msg=>`<p class="empty">${esc(msg)}</p>`
const monthOptions=(lease,current)=>months(lease).map(m=>option(m,period(m),current)).join('')
function reviewPage(){
  if(locationFilter && !leaseBy(locationFilter)) locationFilter=''
  const periods=[...new Set(result.rows.map(r=>r.month))].sort()
  if(periodFilter && !periods.includes(periodFilter)) periodFilter=periods.at(-1)||''
  visible=result.rows.filter(r=>(!periodFilter||r.month===periodFilter)&&(!locationFilter||r.lease.id===locationFilter)&&
    (mode==='all'||r.variance!==0||r.unresolved)).sort((a,b)=>Number(b.variance!==0)-Number(a.variance!==0)||a.month.localeCompare(b.month)||a.lease.name.localeCompare(b.lease.name))
  const known=visible.filter(r=>r.variance!==null), net=known.reduce((n,r)=>n+r.variance,0)
  const over=known.filter(r=>r.variance>0),under=known.filter(r=>r.variance<0)
  const places=new Map(visible.map(r=>[r.lease.id,r.unresolved]))
  const stat=(name,val,note)=>`<div class="stat"><span class="kicker">${name}</span><strong>${val}</strong><small>${note}</small></div>`
  return hero('Rent review',action('import','Import payments')+action('export','Export report','','primary'))+
    `<section class="stats" aria-label="Review totals">${stat('Net variance',known.length?signed(net):'—',known.length+' comparable service months')}
    ${stat('Overpaid',money(over.reduce((n,r)=>n+r.variance,0)),over.length+' overpaid')}
    ${stat('Underpaid',money(under.reduce((n,r)=>n-r.variance,0)),under.length+' underpaid')}
    ${stat('Unallocated',money([...places.values()].reduce((n,v)=>n+v,0)),'Across visible locations')}</section>
    <section class="panel"><div class="sectionhead"><div><h2>Monthly ledger</h2><small>Select a location row to inspect its lease and payment evidence.</small></div></div>
    <div class="filters"><label>Service month<select id="month-filter">${option('','All months',periodFilter)+periods.map(m=>option(m,period(m),periodFilter)).join('')}</select></label>
    <label>Location<select id="location-filter">${option('','All locations',locationFilter)+state.leases.map(l=>option(l.id,l.name,locationFilter)).join('')}</select></label>
    <label>Show<select id="mode-filter">${option('all','All results',mode)+option('review','Needs review',mode)}</select></label></div>
    ${visible.length?`<div class="scroll"><table class="ledger"><thead><tr><th>Location / service month</th><th>Status</th><th class="num">Expected</th><th class="num">Allocated</th><th class="num">Variance</th><th class="num">Excluded</th></tr></thead><tbody>${visible.map((r,i)=>`<tr><td>${action('trace',r.lease.name,i,'textbtn')}<small>${period(r.month)}</small></td><td>${badge(r)}${r.unresolved?'<small class="statusline">Provisional · unallocated cash</small>':''}</td>
    <td class="num" data-label="Expected">${money(r.expected)}</td><td class="num" data-label="Allocated">${money(r.allocated)}</td><td class="num strong ${r.variance>0?'over':r.variance<0?'under':''}" data-label="Variance">${signed(r.variance)}</td><td class="num" data-label="Excluded">${money(r.charges)}</td></tr>`).join('')}</tbody></table></div>`:empty('No service months match this view.')}
    <p class="panelnote">Variance = allocated base rent less expected base rent. Missing terms are excluded from the net.</p></section>`
}
function termText(t){
  return `<div class="entry"><b>${esc(t.clause)}</b> · ${t.type==='free'?'Explicit free rent':money(t.rate)+' / month'}<small class="stack">${t.start} to ${t.end} · ${rules[t.rule]}</small></div>`
}
function paymentText(p){
  return `<b>${esc(p.id)}</b> · ${money(p.amount)} original payment<small class="stack">Paid ${p.date} · ${esc(p.source)} · row ${p.row} · ${kinds[p.kind]}</small>`
}
function signingHelp(r){
  if(!signingMonth(r.lease,r.month))return ''
  const {items,errors}=previewImport(state,signingFile.text,signingFile.name)
  let body
  if(errors.length){
    body='<p>The journal already uses SIGN-5000 for a different transaction. Review the original row in Payments.</p>'
  }else if(!items[0].skip){
    body='<p>Clause §3.2 assigns the $5,000 signing payment dated August 22, 2025 to this month. Its sample journal row, SIGN-5000, has not been imported.</p>'+
      action('signing-import','Import sample signing payment')
  }else{
    const payment=payBy(items[0].p.id)
    const remaining=result.remaining.get(payment.id)
    const elsewhere=state.allocations.filter(a=>a.payment===payment.id && a.month!==r.month)
    if(!remaining && !elsewhere.length)return ''
    const assignments=elsewhere.map(a=>money(a.amount)+' allocated to '+period(a.month)).join(', ')
    body=assignments?'<p>'+assignments+'.</p>':''
    if(remaining){
      body+='<p>'+money(remaining)+' of the signing payment is unallocated. Open the payment below to choose a service month.</p>'
    }else if(!r.evidence.some(a=>a.p.id===payment.id)){
      body+='<div class="entry">'+paymentText(payment)+'</div>'+action('allocate','Inspect allocation',payment.id,'textbtn')
    }
  }
  return '<section class="detail-section"><h3>Sample signing payment</h3>'+body+'</section>'
}
function refreshSigningView(){
  const row=result.rows.find(r=>signingMonth(r.lease,r.month))
  if(!row){close();return}
  if(signingView==='preview' && !payBy('SIGN-5000'))showPreview()
  else trace(row)
}
function trace(r){
  const tile=(name,val)=>`<div><small>${name}</small><strong>${val}</strong></div>`
  showDialog(r.lease.name+' · '+period(r.month),`<div class="splitline"><p class="muted">${esc(r.lease.title)} · Service month ${r.month}</p>${badge(r)}</div>
  <div class="metricline foot">${tile('Expected rent',money(r.expected))+tile('Allocated',money(r.allocated))+tile('Variance',signed(r.variance))}</div>
  <section class="detail-section"><h3>Applicable lease terms</h3>${r.terms.map(termText).join('')}${r.outsideLease?'<p>This charge falls outside the lease dates. It is shown in its payment month and excluded from base rent.</p>':r.expected===null?'<p>Missing terms for lease dates in this month. Expected rent and variance are unresolved.</p>':''}
  ${action('lease','Open lease',r.lease.id,'textbtn')}</section>
  ${signingHelp(r)}<section class="detail-section"><h3>Payment rows and allocations</h3>${r.evidence.map(({p,amount})=>`<div class="entry">${paymentText(p)}<p>${money(amount)} allocated to <strong>${period(r.month)}</strong></p>${action('allocate','Correct allocation',p.id,'textbtn')}</div>`).join('')||'<p class="muted">No base payments allocated to this service month.</p>'}</section>
  ${r.excluded.length?`<section class="detail-section"><h3>Excluded charges · ${money(r.charges)}</h3>${r.excluded.map(p=>`<div class="entry">${paymentText(p)}</div>`).join('')}</section>`:''}
  ${r.pending.length?`<section class="detail-section"><h3>Provisional · unallocated location payments</h3>${r.pending.map(p=>`<div class="entry">${paymentText(p)}<p>${money(result.remaining.get(p.id))} awaiting a service month.</p>${action('allocate','Allocate payment',p.id,'textbtn')}</div>`).join('')}</section>`:''}`)
  if(signingMonth(r.lease,r.month))signingView='detail'
}
function leasesPage(){
  return hero('Lease schedules',action('new-lease','Add location and lease','','primary'))+`<div class="lease-grid">${state.leases.map(l=>`<article class="lease-card"><span class="eyebrow">${esc(l.id)}</span><h2>${esc(l.name)}</h2><p>${esc(l.title)}</p><small>${l.start} to ${l.end}</small><p>${l.terms.length} confirmed rent terms</p>${action('lease','Open lease',l.id)}</article>`).join('')}</div>`
}
function leaseDetail(l){
  const src=excerptFor(l)
  showDialog(l.name+' · '+l.title,`<p class="muted">Location ID ${esc(l.id)} · ${l.start} to ${l.end}</p>
  ${src.length?`<section class="detail-section sample-source"><h3>Fictional lease excerpt</h3>${src.map(([clause,text])=>`<p><b>${esc(clause)}</b><br>${esc(text)}</p>`).join('')}<p>Partial first months use actual calendar days.</p></section>`:''}
  <div class="sectionhead"><h3>Confirmed rent terms</h3>${action('term','Add term',l.id)}</div>
  ${l.terms.map((t,i)=>termText(t)+action('edit-term','Review or edit term',i,'textbtn')).join('')||empty('No confirmed terms. Months remain unresolved until terms are entered.')}`)
  $('#dialog-body').dataset.lease=l.id
}
function leaseForm(){
  showDialog('Add location and lease',`<form id="lease-form"><div class="formgrid">${field('Location ID','id','text')+field('Location name','name','text')+field('Lease title','title','text')+field('Lease start','start','date')+field('Lease end','end','date')}</div>${primary('Create lease')}</form>`)
}
function field(title,name,type,value=''){
  return `<label>${title}<input required name="${name}" type="${type}" value="${esc(value)}" ${type==='number'?'step="0.01" min="0"':''}></label>`
}
function termForm(l,index=-1){
  const t=l.terms[index]||{start:l.start,end:l.end,type:'fixed',clause:'',rule:'',rate:null}
  showDialog('Confirm rent term',`<p>${esc(l.name)} · ${esc(l.title)}</p><form id="term-form" data-lease="${esc(l.id)}" data-index="${index}"><div class="formgrid">
  ${field('Effective from','start','date',t.start)+field('Effective through','end','date',t.end)}
  <label>Term type<select name="type">${option('fixed','Fixed base rent',t.type)+option('free','Free rent (waived)',t.type)}</select></label>
  ${field('Monthly base rent ($)','rate','number',t.rate===null?'':decimal(t.rate))}
  <label>Proration rule<select required name="rule">${option('','Select rule',t.rule)+Object.entries(rules).map(([k,v])=>option(k,v,t.rule)).join('')}</select></label>
  ${field('Clause reference','clause','text',t.clause)}</div><p class="small-info">A full month is distributed by calendar-day share when terms change within it.</p><div class="foot">${primary('Confirm term')}</div></form>`)
  syncRate()
}
function syncRate(){const f=$('#term-form');if(f){f.elements.rate.disabled=f.elements.type.value==='free';if(f.elements.rate.disabled)f.elements.rate.value='0.00'}}
function paymentsPage(){
  const payments=[...state.payments].sort((a,b)=>(result.remaining.get(b.id)||0)-(result.remaining.get(a.id)||0)||b.date.localeCompare(a.date))
  return hero('Payment journal',action('import','Import payments','','primary'))+`<section class="panel"><div class="sectionhead"><h2>Original transactions</h2><small>${payments.length} payment rows</small></div>
  <div class="scroll"><table class="ledger"><thead><tr><th>Transaction / source</th><th>Location</th><th>Payment date</th><th>Charge type</th><th class="num">Amount</th><th>Allocation</th></tr></thead><tbody>
  ${payments.map(p=>`<tr><td><b>${esc(p.id)}</b><small>${esc(p.source)} · row ${p.row}</small></td><td data-label="Location">${esc(leaseBy(p.location).name)}</td><td data-label="Payment date">${p.date}</td><td data-label="Charge type">${kinds[p.kind]}</td><td class="num" data-label="Amount">${money(p.amount)}</td><td>${p.kind==='base'?action('allocate',result.remaining.get(p.id)?'Allocate '+money(result.remaining.get(p.id)):'Review allocation',p.id,'textbtn'):'Excluded'}</td></tr>`).join('')}</tbody></table></div></section>`
}
function allocationLine(l,month='',amount=''){
  return `<div class="allocation"><label class="field">Service month<select name="month" required>${option('','Select month',month)+monthOptions(l,month)}</select></label><label class="field">Allocated amount ($)<input name="amount" type="number" min="0.01" step="0.01" required value="${amount}"></label>${action('remove-line','Remove')}</div>`
}
function allocationForm(p){
  const l=leaseBy(p.location),arr=state.allocations.filter(a=>a.payment===p.id)
  showDialog('Allocate payment',`<div class="entry">${paymentText(p)}<p>${esc(l.name)} · Original service month: ${esc(p.month||'Unspecified')}</p></div>
  <form id="alloc-form" data-id="${esc(p.id)}"><div id="alloc-lines">${arr.length?arr.map(a=>allocationLine(l,a.month,decimal(a.amount))).join(''):allocationLine(l,'',decimal(p.amount))}</div>
  <div class="actions foot">${action('add-line','Add service month')+primary('Save allocations')}</div><p class="small-info foot">Any remainder stays unallocated. Saving replaces the assignment for this payment.</p></form>`)
}
function importDialog(file=null){
  draftFile=file
  showDialog('Import payments',`<p>Upload a journal CSV to preview its rows. A blank base-rent service month leaves the payment unallocated.</p>
  <p class="foot">${action('template','Download sample CSV template','','textbtn')}</p><label class="field foot">Payments CSV<input type="file" accept=".csv,text/csv" id="csv-file"></label><div id="preview"></div>`)
  if(file){
    signingView='preview'
    showPreview()
  }
}
function showPreview(){
  const {items,errors}=previewImport(state,draftFile.text,draftFile.name)
  $('#preview').innerHTML=`<section class="detail-section"><h3>Import preview</h3><p>${items.filter(i=>!i.skip).length} new · ${items.filter(i=>i.skip).length} already imported · ${errors.length} errors</p>
  <div class="error">${errors.map(esc).join('\n')}</div>${items.map(({p,skip})=>`<div class="entry">${paymentText(p)}<p>${esc(p.location)} · ${esc(p.month||'Unallocated')} · ${skip?'Already imported':'New'}</p></div>`).join('')}
  <button class="primary" data-act="apply" ${errors.length || (signingView==='preview' && items.every(item=>item.skip))?'disabled':''}>Apply import</button></section>`
}
function backupPage(){
  return hero('Workspace backup')+`<div class="backupcards"><section class="lease-card"><h2>Save a backup</h2><p>Download all leases, original payments and current allocations as one JSON file.</p>${action('backup-download','Download backup')}</section>
  <section class="lease-card"><h2>Restore a workspace</h2><p>Review a saved backup before replacing the workspace in this browser.</p><label class="field">Backup JSON<input type="file" accept=".json,application/json" id="backup-file"></label></section></div>`
}
function render(calculated=review(state)){
  result=calculated
  for(const a of document.querySelectorAll('nav a')){if(a.hash==='#'+tab())a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
  $('#main').innerHTML=({review:reviewPage,leases:leasesPage,payments:paymentsPage,backup:backupPage})[tab()]()
}
async function act(b){
  const id=b.dataset.id
  switch(b.dataset.act){
    case 'trace':return trace(visible[Number(id)])
    case 'lease':return leaseDetail(leaseBy(id))
    case 'new-lease':return leaseForm()
    case 'term':return termForm(leaseBy(id))
    case 'edit-term':return termForm(leaseBy($('#dialog-body').dataset.lease),Number(id))
    case 'allocate':return allocationForm(payBy(id))
    case 'remove-line':return b.closest('.allocation').remove()
    case 'add-line':return $('#alloc-lines').insertAdjacentHTML('beforeend',allocationLine(leaseBy(payBy($('#alloc-form').dataset.id).location)))
    case 'signing-import':{
      syncIdle()
      if(b.isConnected && $('#dialog').open)importDialog(signingFile)
      return
    }
    case 'import':return importDialog()
    case 'template':return download('sample-payments.csv',template,'text/csv;charset=utf-8')
    case 'apply':{
      const count=state.payments.length
      const fromSigning=signingView==='preview'
      const base=stored
      try { await save(applyImport(state,draftFile.text,draftFile.name),base) }
      catch(error){
        if(fromSigning){
          syncIdle()
          // A competing Apply can finish while this tab waits for the write lock.
          if(base!==stored && signingView==='detail' && payBy('SIGN-5000'))return
        }
        throw error
      }
      if(fromSigning){
        const row=result.rows.find(r=>signingMonth(r.lease,r.month))
        if(row){trace(row);return}
      }
      close();return notice((state.payments.length-count)+' new payments applied')
    }
    case 'export':return exportCurrent(false)
    case 'backup-download':return exportCurrent(true)
    case 'restore':await save(restoreCandidate.workspace,restoreCandidate.base);close();return notice('Workspace restored')
  }
}
function handleError(error){if($('#dialog').open)$('#dialog-error').textContent=error.message;else notice(error.message)}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-act]');if(b){try{await act(b)}catch(err){handleError(err)}}})
document.addEventListener('change',async e=>{
  try {
    if(e.target.id==='month-filter'){periodFilter=e.target.value;render()}
    if(e.target.id==='location-filter'){locationFilter=e.target.value;render()}
    if(e.target.id==='mode-filter'){mode=e.target.value;render()}
    if(e.target.name==='type')syncRate()
    if(e.target.id==='csv-file'){
      const file=e.target.files[0];signingView='';draftFile=null;$('#preview').replaceChildren()
      if(file){const text=await file.text();if(e.target.files[0]===file && e.target.isConnected){draftFile={name:file.name,text};showPreview()}}
    }
    if(e.target.id==='backup-file'){
      const file=e.target.files[0];if(!file)return
      restoreCandidate=null
      const base=stored
      const workspace=validate(JSON.parse(await file.text()))
      if(!e.target.isConnected || e.target.files[0]!==file)return
      e.target.value=''
      restoreCandidate={workspace,base}
      showDialog('Replace current workspace?',`<p>This backup contains ${workspace.leases.length} leases, ${workspace.payments.length} transactions and ${workspace.allocations.length} allocations.</p><div class="foot">${action('restore','Restore backup','','primary')}</div>`)
    }
  }catch(err){handleError(err)}
})
document.addEventListener('submit',async e=>{
  e.preventDefault();const f=e.target,v=Object.fromEntries(new FormData(f))
  try{
    if(f.getAttribute('id')==='lease-form'){
      const l={...v,id:v.id.trim(),name:v.name.trim(),title:v.title.trim(),terms:[]}
      await save({...state,leases:[...state.leases,l]});leaseDetail(l)
    }
    if(f.getAttribute('id')==='term-form'){
      const l=leaseBy(f.dataset.lease),i=Number(f.dataset.index)
      const t={start:v.start,end:v.end,type:v.type,rule:v.rule,clause:v.clause.trim(),rate:v.type==='free'?0:toCents(v.rate)}
      const terms=[...l.terms];if(i<0)terms.push(t);else terms[i]=t
      const next={...l,terms:terms.sort((a,b)=>a.start.localeCompare(b.start))}
      await save({...state,leases:state.leases.map(item=>item===l?next:item)});leaseDetail(next);notice('Rent term confirmed')
    }
    if(f.getAttribute('id')==='alloc-form'){
      const entries=[...f.querySelectorAll('.allocation')].map(line=>({month:line.querySelector('select').value,amount:toCents(line.querySelector('input').value)}))
      await save(replaceAllocations(state,f.dataset.id,entries));close();notice('Allocations saved')
    }
  }catch(err){handleError(err)}
})
window.addEventListener('hashchange',()=>{close();if(state)render()})
try{
  if(!navigator.locks)throw Error('Open the loopback address in a browser with Web Locks support, such as Edge.')
  stored=localStorage.getItem(KEY);state=validate(stored===null?sample():JSON.parse(stored));render()
}catch(err){$('#main').innerHTML=`<h1>Workspace could not open</h1><p>${esc(err.message)}</p><p>Existing browser storage has been preserved.</p>`}
