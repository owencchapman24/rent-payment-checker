# Commercial rent review

Confirmed terms have inclusive effective dates, a monthly fixed base rent or explicit waiver, a clause reference and a selected proration rule. Reject overlaps. Uncovered lease days leave the month unresolved. Actual-days uses inclusive calendar days divided by the month's length. Fixed-30 divides by 30 with a one-month cap. A full month earns the full rate under either rule.

Calculate in integer cents with exact fractions during proration. Round the month's obligation half up to cents. In the historical benchmark retain fractions through aggregation, then independently round each requested figure half up. Variance equals allocated base rent less expected base rent. Positive means overpaid.

Only explicit allocations assign cash to service months. Unassigned base payments remain visible and make the location's results provisional. Missing terms have no numeric variance. Keep each location exception visible even when the net is zero. Show tax, CAM, percentage rent and other charges outside the base-rent comparison.

## Acceptance examples recorded before implementation

| Case | Given | Expected |
|---|---|---|
| A | June $10,000, July rate drops to $9,500 effective July 1, both paid $10,000 | June balances, July is $500 over |
| B | August waived, $300 maintenance paid | $0 base variance, $300 CAM visible |
| C | $5,000 paid at signing for month 13 | Month 13 balances after allocation, signing date and service month traceable |
| D | $2,000 and $3,000 paid toward one $5,000 month | Balanced, both source rows traceable |
| E | A is $500 over, B is $500 under | Net $0, two location exceptions |
| F | $5,000 without a reliable service month | $5,000 unallocated, affected results marked provisional with reason |


For a lease covering an entire service month, every dated segment receives its occupied share of the actual calendar month. Thus two fixed-30 segments at an unchanged rate total one monthly rent, including in February and 31-day months. For a partial lease month, use each term's selected denominator. The HUD benchmark uses its own occupied-days/30 assumption regardless of calendar month.
