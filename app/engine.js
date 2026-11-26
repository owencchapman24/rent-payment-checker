// Money is stored as integer cents. Rational amounts exist only during calculation.
export const rules = { actual: 'Actual calendar days', fixed30: '30-day month, capped' }
export const kinds = { base: 'Base rent', cam: 'Maintenance / CAM', tax: 'Tax', percentage: 'Percentage rent', other: 'Other' }

function need(ok, message) { if (!ok) throw new Error(message) }
function owns(object, key) { return typeof key === 'string' && Object.hasOwn(object, key) }
function fields(record, required, optional = []) {
  need(record && typeof record === 'object' && !Array.isArray(record), 'Expected a workspace record')
  const keys = Object.keys(record)
  need(required.every(k => keys.includes(k)) && keys.every(k => required.includes(k) || optional.includes(k)),
    'Unexpected or missing fields in workspace record (' + required.join(', ') + ')')
}
function label(value, field) {
  need(typeof value === 'string' && value.trim() && value.length <= 300, 'Enter a valid ' + field)
}
function cents(value, positive = false) {
  need(Number.isSafeInteger(value) && value >= (positive ? 1 : 0), 'Invalid amount in cents')
}
export function toCents(input) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(input).trim())
  need(match, 'Amount must be dollars with at most two decimal places')
  const result = Number(BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0')))
  cents(result)
  return result
}
export function decimal(value) {
  const amount = BigInt(value)
  const abs = amount < 0n ? -amount : amount
  return (amount < 0n ? '-' : '') + (abs / 100n) + '.' + String(abs % 100n).padStart(2, '0')
}
export function dateOK(s) {
  if (typeof s !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s
}
const first = (date) => date.slice(0, 7)
const day = (date) => Number(date.slice(8))
export function monthEnd(month) {
  const [year, number] = month.split('-').map(Number)
  return month + '-' + new Date(Date.UTC(year, number, 0)).getUTCDate()
}
export function months(lease) {
  const list = []
  let date = new Date(lease.start.slice(0, 7) + '-01T00:00:00Z')
  while (date.getUTCFullYear() <= 9999 && first(date.toISOString()) <= first(lease.end)) {
    list.push(first(date.toISOString()))
    date.setUTCMonth(date.getUTCMonth() + 1)
  }
  return list
}
function inside(lease, month) {
  return typeof month === 'string' && dateOK(month + '-01') && first(lease.start) <= month && month <= first(lease.end)
}
export function fraction(n, d = 1n) { return { n: BigInt(n), d: BigInt(d) } }
export function plus(a, b) {
  let x = a.d, y = b.d
  while (y) [x, y] = [y, x % y]
  return fraction(a.n * (b.d / x) + b.n * (a.d / x), a.d * (b.d / x))
}
export function rounded(amount, unit = 1n) {
  const divisor = amount.d * unit
  return Number((2n * amount.n + divisor) / (2n * divisor))
}
export function prorate(rate, occupied, calendarDays, rule) {
  cents(rate)
  need(owns(rules, rule) && Number.isInteger(calendarDays) && calendarDays >= 28 && calendarDays <= 31 &&
    Number.isInteger(occupied) && occupied >= 0 && occupied <= calendarDays, 'Invalid proration inputs')
  const divisor = rule === 'actual' ? calendarDays : 30
  const days = occupied === calendarDays ? divisor : Math.min(occupied, divisor)
  return fraction(BigInt(rate) * BigInt(days), divisor)
}
function validateLease(lease) {
  fields(lease, ['id','name','title','start','end','terms'], ['sourceRef'])
  if (Object.hasOwn(lease, 'sourceRef')) label(lease.sourceRef, 'source reference')
  label(lease.id, 'location ID'); label(lease.name, 'location name'); label(lease.title, 'lease title')
  need(dateOK(lease.start) && dateOK(lease.end) && lease.start <= lease.end, 'Invalid lease dates')
  need(Array.isArray(lease.terms), 'Missing lease terms list')
  for (const term of lease.terms) {
    fields(term, ['start','end','rate','rule','type','clause'])
    need(dateOK(term.start) && dateOK(term.end) && lease.start <= term.start &&
      term.start <= term.end && term.end <= lease.end, 'Term dates must fall inside the lease')
    need(owns(rules, term.rule), 'Select a proration rule')
    label(term.clause, 'clause reference')
    cents(term.rate)
    need(['fixed','free'].includes(term.type) && (term.type === 'free' ? term.rate === 0 : term.rate > 0),
      'Use an explicit free-rent term for zero rent')
  }
  let previous = ''
  for (const term of [...lease.terms].sort((a,b) => a.start.localeCompare(b.start))) {
    need(term.start > previous, 'Overlapping lease terms')
    previous = term.end
  }
}
export function validate(state) {
  fields(state, ['version','leases','payments','allocations'])
  need(state.version === 1 && Array.isArray(state.leases) && Array.isArray(state.payments) &&
    Array.isArray(state.allocations), 'Unsupported workspace format')
  const locations = new Map(), payments = new Map(), assigned = new Map()
  for (const lease of state.leases) {
    validateLease(lease)
    need(!locations.has(lease.id), 'Duplicate location ID')
    locations.set(lease.id, lease)
  }
  let cash = 0
  for (const p of state.payments) {
    fields(p, ['id','location','date','source','row','amount','kind','month'])
    label(p.id, 'transaction ID'); label(p.source, 'source filename')
    need(Number.isSafeInteger(p.row) && p.row >= 2, 'Invalid source row')
    need(!payments.has(p.id), 'Duplicate transaction ID ' + p.id)
    need(locations.has(p.location), 'Unknown location ' + p.location)
    need(dateOK(p.date), 'Invalid payment date')
    need(owns(kinds, p.kind), 'Unknown charge type')
    need(p.month === '' || inside(locations.get(p.location), p.month), 'Service month outside lease')
    cents(p.amount, true)
    cash += p.amount; cents(cash)
    payments.set(p.id, p)
  }
  const pairs = new Set()
  for (const a of state.allocations) {
    fields(a, ['payment','month','amount'])
    const p = payments.get(a.payment)
    need(p?.kind === 'base', 'Allocate a base-rent payment')
    need(inside(locations.get(p.location), a.month), 'Allocation month outside lease')
    cents(a.amount, true)
    const key = JSON.stringify([a.payment, a.month])
    need(!pairs.has(key), 'Duplicate service month for this payment')
    pairs.add(key)
    const total = (assigned.get(p.id) || 0) + a.amount
    need(total <= p.amount, 'Allocations exceed original payment')
    assigned.set(p.id, total)
  }
  return state
}
export function replaceAllocations(state, payment, entries) {
  need(state.payments.some(p => p.id === payment && p.kind === 'base'), 'Unknown base payment')
  return validate({ ...state, allocations: state.allocations.filter(a => a.payment !== payment)
    .concat(entries.map(({month,amount}) => ({payment,month,amount}))) })
}
export function obligation(lease, month) {
  const begin = [lease.start, month + '-01'].sort().at(-1)
  const end = [lease.end, monthEnd(month)].sort()[0]
  const terms = lease.terms.filter(t => t.start <= end && t.end >= begin).sort((a,b) => a.start.localeCompare(b.start))
  // Partition a full service month into calendar-day shares, including fixed-30 terms.
  const fullMonth = day(begin) === 1 && end === monthEnd(month)
  let days = 0, total = fraction(0)
  for (const term of terms) {
    const occupied = day([end,term.end].sort()[0]) - day([begin,term.start].sort().at(-1)) + 1
    days += occupied
    total = plus(total, prorate(term.rate, occupied, day(monthEnd(month)), fullMonth ? 'actual' : term.rule))
  }
  return { terms, expected: days === day(end) - day(begin) + 1 ? rounded(total) : null }
}
export function review(state) {
  validate(state)
  const payments = new Map(state.payments.map(p => [p.id, p]))
  const remaining = new Map(state.payments.filter(p => p.kind === 'base').map(p => [p.id,p.amount]))
  const grouped = new Map()
  const group = (lease,month) => {
    const key = JSON.stringify([lease,month])
    if (!grouped.has(key)) grouped.set(key, { evidence: [], excluded: [] })
    return grouped.get(key)
  }
  for (const a of state.allocations) {
    const p = payments.get(a.payment)
    remaining.set(p.id, remaining.get(p.id) - a.amount)
    group(p.location,a.month).evidence.push({ p, amount: a.amount })
  }
  for (const p of state.payments) {
    if (p.kind !== 'base') group(p.location,p.month || first(p.date)).excluded.push(p)
  }
  const rows = []
  const sortId = (a,b) => a.id.localeCompare(b.id)
  for (const lease of [...state.leases].sort(sortId)) {
    const pending = state.payments.filter(p => p.location === lease.id && remaining.get(p.id) > 0).sort(sortId)
    const unresolved = pending.reduce((n,p) => n + remaining.get(p.id),0)
    // Unscheduled excluded charges use their cash month, even outside the lease.
    const periodList = new Set(months(lease))
    for (const p of state.payments) if (p.location === lease.id && p.kind !== 'base') periodList.add(p.month || first(p.date))
    for (const month of [...periodList].sort()) {
      const outsideLease = !inside(lease,month)
      const { terms, expected } = !outsideLease ? obligation(lease,month) : {terms:[], expected:null}
      const { evidence, excluded } = group(lease.id,month)
      evidence.sort((a,b) => sortId(a.p,b.p)); excluded.sort(sortId)
      const allocated = evidence.reduce((n,a) => n + a.amount,0)
      rows.push({ lease, month, outsideLease, terms, expected, allocated, variance: expected === null ? null : allocated - expected,
        evidence, excluded, charges: excluded.reduce((n,p) => n + p.amount,0), pending, unresolved })
    }
  }
  return { rows, remaining }
}
