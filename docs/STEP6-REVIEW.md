# Independent review and corrective verification

The independent reviewer used headless Edge and a fresh checkout of `95ec72dd0b14028628bb64c99547a3a0ec5442b2`. The reviewer's active model selector showed GPT-6.2 Astra, high reasoning. All 18 original tests passed. The reviewer used fictional leases and a separate calculation of the public HUD schedule.

## Seven owner checks

| Attempt | Independent observation | Corrected-build check |
|---|---|---|
| Double allocate cash | An extra September cent was rejected as a duplicate month. Moving the cent to August exceeded the signing payment. | Both form errors reproduced. A valid $4,500/$500 split could be corrected to $4,000/$1,000. Reload and a renamed repeat import preserved both lines and the original row. |
| Turn a missing term into zero | Leaving March 16 uncovered made expected rent and variance unknown. A dated waiver for that day produced $4,500 due across the other 30 days. | Recreated all terms through the UI. The export changed from blank expectation and variance to a known amount. Leap February produced $1,500 and the partial April obligation rounded to $500.03. |
| Suppress maintenance under a waiver | August Market Street showed explicit free rent, a balanced base obligation and a separate $300 CAM receipt. | Reopened the waiver and CAM evidence. Four different excluded charge types on the March test lease also remained separate and summed to $26.01. |
| Count a signing payment twice | Before allocation, the $5,000 made 13 months provisional. Applying it to month 13 balanced all 13 months. | Exported all 13 rows. The receipt occurred exactly once with its August 2025 cash date, September 2026 service month and original source row. |
| Hide one location behind another | July kept the +$500 and −$500 rows with a zero net. June balanced, including two Mill House receipts for $2,000 and $3,000. | The July filtered download retained both exceptions and the Market amendment. Both June source rows were traced. |
| Partially import a bad file | One good row then an invalid date, and two good rows then an invalid amount, both blocked Apply. | Errors identified rows 3 and 4 respectively. Closing and reloading left the downloaded backup byte-identical. |
| Break agreement after restore or export | Valid backup roundtrip, invalid JSON and dangling references behaved correctly. A month array hid $4,000, a valid smaller restore hid a $5,000 shortfall, and a second tab exported a stale balance. | Replayed each restore and the two-tab export. Corrections and observed amounts are below. |

## Five confirmed defects

1. **Cash disappeared from the ledger.** A one-element array containing September passed month validation through type coercion. Restore now checks record fields, primitive types, references and allocation limits before replacement. Rejected files preserve the workspace. After uploading the malformed backup and reloading, the backup was byte-identical, September still showed $4,000 allocated and $1,000 underpaid, August retained the other $1,000 and no cash was unallocated.
2. **A removed location remained in the filter.** Restoring the original portfolio while filtered to LARCH previously produced an empty ledger and header-only export. The filter now clears removed locations and selects a valid period. The control, visible September row and export agreed on Harbor Annex, $5,000 due, $0 allocated and −$5,000 variance.
3. **Another tab could download old figures.** The stale export showed $4,500 instead of $4,500.01. Tabs now refresh idle views from storage, exports read the current state under a shared lock, and writes check the originating snapshot under an exclusive lock. Replayed the one-cent allocation and exported +$0.01 in the second tab without reloading. Concurrent imports admitted one save, rejected the stale form and retained both transactions after retry.
4. **A reused location ID showed unrelated clauses.** Creating Juniper Hall as MARKET in an empty restored workspace used to attach the 2026 retail excerpt. Seed leases now carry source references checked against their lease identity. The original sample still opens its source. Juniper Hall showed zero confirmed terms and no excerpt.
5. **A post-lease charge claimed active terms were missing.** The May $15.21 CAM receipt follows the April 15 lease end. Its row, trace and export now identify an outside-term excluded charge, with source row retained and base expectation and variance blank.

The CSV review also identified formula-prefixed label cells. Export now prefixes spreadsheet-sensitive location IDs, names and lease titles with an apostrophe. A harmless arithmetic label and fictional names verified the downloaded text, original backup strings and numeric negative variance. No spreadsheet execution was required.

## Reproduction

Run `npm.cmd test`, `npm.cmd run build`, and `npm.cmd run test:browser`. The browser replay is in [review-browser.mjs](../tests/review-browser.mjs). It uses isolated Edge storage, normal forms, uploads and downloaded CSV/JSON. All seven owner attempts and five original defect scenarios were exercised.

The historical gate reproduced all 118 published row figures. Changing only disposable sample 30 from 16 to 17 days at $1,515 ÷ 30 increased rent due by $50.50 and decreased overpayment by $50.50. Revised totals were $48,099.20 due and $51,184.80 overpaid. Both committed CSV fixtures match the reviewed baseline.
