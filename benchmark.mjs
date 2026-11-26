import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { fraction, plus, prorate, rounded, toCents, decimal } from './app/engine.js'

export function readInputs() {
  const lines=readFileSync(new URL('./fixtures/inputs.csv',import.meta.url),'utf8').trim().split(/\r?\n/)
  return lines.slice(1).map(line=>{
    const [id,start,days,paid]=line.split(',')
    return {id:Number(id),start,days:Number(days),paid:toCents(paid)}
  })
}
export function audit(inputs) {
  const rows=inputs.map(input=>{
    // Appendix C assumes occupied days / 30 capped at a full month.
    const due=prorate(input.paid, Math.min(input.days,30),30,'fixed30')
    const over=fraction(BigInt(input.paid)*due.d-due.n,due.d)
    return {...input,due,over}
  })
  const sum=key=>rows.reduce((total,row)=>plus(total,row[key]),fraction(0))
  return {rows,paid:rows.reduce((n,r)=>n+r.paid,0),count:rows.filter(r=>r.over.n>0n).length,
    due:sum('due'),over:sum('over')}
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const result=audit(readInputs())
  console.log('Honolulu · occupied days / 30 capped at full rent')
  console.log(result.rows.length+' payments, '+result.count+' overpayments')
  console.log('Paid $'+decimal(result.paid)+', prorated $'+decimal(rounded(result.due))+', overpaid $'+decimal(rounded(result.over)))
}

