import { months } from './engine.js'
const term=(start,end,rate,clause)=>({start,end,rate,clause,rule:'actual',type:rate?'fixed':'free'})
export const template = 'transaction_id,location_id,payment_date,amount,charge_type,service_month\r\nSIGN-5000,ANNEX,2025-08-22,5000.00,base,\r\n'
const excerpts = {
  MARKET: [
    ['§4.1 · Base rent','Monthly base rent for June 2026 is $10,000.'],
    ['Amendment 1 §2 · Rent reduction','Beginning July 1, 2026, monthly base rent is $9,500.'],
    ['Rider §3 · Abatement','Base rent is waived for August 2026. Maintenance charges remain payable.']
  ],
  MILL: [['§5 · Fixed rent','Monthly base rent from June through August 2026 is $5,000.']],
  ANNEX: [['§3 · Fixed rent','Monthly base rent is $5,000 from September 1, 2025 through September 30, 2026.'],
    ['§3.2 · Payment at signing','The $5,000 advance paid on August 22, 2025 applies to September 2026, the thirteenth service month.']]
}
const sampleLeases=[
    {sourceRef:'sample-market-v1',id:'MARKET',name:'Market Street',title:'Retail lease',start:'2026-06-01',end:'2026-08-31',
      terms:[term('2026-06-01','2026-06-30',1000000,'§4.1'),term('2026-07-01','2026-07-31',950000,'Amendment 1 §2'),term('2026-08-01','2026-08-31',0,'Rider §3')]},
    {sourceRef:'sample-mill-v1',id:'MILL',name:'Mill House',title:'Studio lease',start:'2026-06-01',end:'2026-08-31',terms:[term('2026-06-01','2026-08-31',500000,'§5')]},
    {sourceRef:'sample-annex-v1',id:'ANNEX',name:'Harbor Annex',title:'Office lease',start:'2025-09-01',end:'2026-09-30',terms:[term('2025-09-01','2026-09-30',500000,'§3; advance in §3.2')]}
  ]
export function excerptFor(lease) {
  const original = sampleLeases.find(l => l.sourceRef === lease.sourceRef)
  const identity = ['id','name','title','start','end']
  return original && identity.every(key => lease[key] === original[key]) ? excerpts[original.id] : []
}
export function signingMonth(lease,month){
  return month==='2026-09' && lease.sourceRef==='sample-annex-v1' && excerptFor(lease).length>0
}

export function sample(){
  const leases=structuredClone(sampleLeases)
  const payments=[], allocations=[]
  const pay=(l,m,amount,kind='base',suffix='')=>{
    const p={id:l.id+'-'+m+suffix,location:l.id,date:m+'-01',month:m,kind,amount,source:'sample-journal.csv',row:payments.length+2}
    payments.push(p)
    if(kind==='base') allocations.push({payment:p.id,month:m,amount})
  }
  for(const l of leases) for(const m of months(l)){
    if(l.id==='ANNEX' && m==='2026-09') continue
    if(l.id==='MARKET' && m==='2026-08') pay(l,m,30000,'cam')
    else if(l.id==='MILL' && m==='2026-06') {pay(l,m,200000,'base','-A');pay(l,m,300000,'base','-B')}
    else pay(l,m,l.id==='MARKET'?1000000:l.id==='MILL' && m==='2026-07'?450000:500000)
  }
  return {version:1,leases,payments,allocations}
}
