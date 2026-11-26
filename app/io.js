import { decimal, kinds, toCents, validate } from './engine.js'
const headers=['transaction_id','location_id','payment_date','amount','charge_type','service_month']
export function csvRows(text) {
  text=text.replace(/^\uFEFF/,'')
  const records=[]
  let fields=[],cell='',quoted=false,closed=false,line=1,start=1
  const finish=()=>{
    fields.push(cell)
    if(fields.some(s=>s.trim()) || fields.length>1) records.push({line:start,fields})
    fields=[]; cell=''; closed=false
  }
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(c==='"' && quoted){
      if(text[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}
    }else if(!quoted && c===','){fields.push(cell);cell='';closed=false}
    else if(c==='\n' || c==='\r'){
      if(c==='\r' && text[i+1]==='\n') i++
      if(quoted) cell+='\n'; else finish()
      line++
      if(!quoted) start=line
    }else if(!quoted && c==='"' && !cell && !closed) quoted=true
    else{
      if(!quoted && (closed || c==='"')) throw new Error('Row '+line+' has an invalid quote')
      cell+=c
    }
  }
  if(quoted) throw new Error('Row '+start+' has an unclosed quote')
  finish()
  return records
}
export function previewImport(state,text,source) {
  const errors=[],items=[],seen=new Set()
  const existing=new Map(state.payments.map(p=>[p.id,p]))
  let records
  try {records=csvRows(text)} catch(e){return {errors:[e.message],items}}
  const header=records.shift()?.fields.map(h=>h.trim())
  if(!header || header.length!==headers.length || headers.some(h=>!header.includes(h)))
    return {errors:['Row 1 must contain these headers: '+headers.join(', ')],items}
  if(!records.length) errors.push('The CSV has no payment rows')
  for(const {line,fields} of records){
    try{
      if(fields.length!==headers.length) throw new Error('Incorrect number of columns')
      const value=key=>fields[header.indexOf(key)].trim()
      const id=value('transaction_id')
      if(seen.has(id)) throw new Error('Duplicate transaction ID in file: '+id)
      seen.add(id)
      const p={id,location:value('location_id'),date:value('payment_date'),amount:toCents(value('amount')),
        kind:value('charge_type'),month:value('service_month'),source,row:line}
      validate({...state,payments:[p],allocations:[]})
      const old=existing.get(id)
      if(old && ['location','date','amount','kind','month'].some(k=>old[k]!==p[k])) throw new Error('Conflicting transaction ID: '+id)
      items.push({p,skip:!!old})
    }catch(e){errors.push('Row '+line+' · '+e.message)}
  }
  return {errors,items}
}
export function applyImport(state,text,source){
  const {errors,items}=previewImport(state,text,source)
  if(errors.length) throw new Error(errors.join('\n'))
  const fresh=items.filter(item=>!item.skip).map(item=>item.p)
  return validate({...state,payments:state.payments.concat(fresh),allocations:state.allocations.concat(
    fresh.filter(p=>p.kind==='base' && p.month).map(p=>({payment:p.id,month:p.month,amount:p.amount})))})
}
export function status(r){
  if(r.outsideLease) return 'Outside lease term'
  if(r.expected===null) return 'Missing terms'
  if(r.variance>0) return 'Overpaid'
  if(r.variance<0) return 'Underpaid'
  return 'Balanced'
}
function source(p) {
  return {transaction_id:p.id,payment_date:p.date,original_amount:decimal(p.amount),original_service_month:p.month,
    charge_type:p.kind,source_file:p.source,source_row:p.row}
}
// Spreadsheet applications may evaluate formula-prefixed text even inside a quoted CSV cell.
function spreadsheetLabel(value) {
  const text = value.normalize('NFKC')
  return /^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + value : value
}
export function report(rows,remaining) {
  const header=['location_id','location','lease','service_month','status','expected_base','allocated_base','variance',
    'excluded_charges','location_unallocated','review_note','confirmed_terms','payment_allocations','excluded_rows','unallocated_rows']
  const csv=[header]
  for(const r of rows){
    const note=[r.outsideLease?'Excluded charge in payment month outside lease dates':r.expected===null?'Uncovered lease dates':'',r.unresolved?'Provisional: location has unallocated cash':''].filter(Boolean).join('. ')
    csv.push([...[r.lease.id,r.lease.name,r.lease.title].map(spreadsheetLabel),r.month,status(r),r.expected===null?'':decimal(r.expected),
      decimal(r.allocated),r.variance===null?'':decimal(r.variance),decimal(r.charges),decimal(r.unresolved),note,
      JSON.stringify(r.terms.map(t=>({clause:t.clause,start:t.start,end:t.end,monthly_rate:decimal(t.rate),type:t.type,rule:t.rule,lease_start:r.lease.start,lease_end:r.lease.end}))),
      JSON.stringify(r.evidence.map(a=>({...source(a.p),service_month:r.month,allocated:decimal(a.amount)}))),
      JSON.stringify(r.excluded.map(source)),JSON.stringify(r.pending.map(p=>({...source(p),unallocated:decimal(remaining.get(p.id))})))])
  }
  return csv.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'
}
