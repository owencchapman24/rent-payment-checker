# Rent Ledger

A local USD base-rent checker for a bookkeeper managing leased locations. It opens directly on a fictional portfolio. Each ledger row links a location and service month to its rent clauses, payment rows and allocations.

Its proration is checked against a public benchmark: the schedule of overpaid rent in HUD Office of Inspector General audit report 2026-LA-1002 (Honolulu). `node benchmark.mjs` recomputes all 59 rows, and a unit test matches every row and the published grand totals. See the [source note](fixtures/SOURCE.md).

![Rent review for July 2026 in the fictional portfolio: Market Street $500 overpaid, Mill House $500 underpaid, Harbor Annex balanced](docs/screenshots/offsetting-exceptions.png)

## Launch on Windows

From the repository root in PowerShell, with Node.js 22 or newer installed, run:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd start -- --dist
```

Open **http://127.0.0.1:4173** in Edge. Keep that terminal open. Press Ctrl+C to stop. A consistent address, port and browser profile reopen the same workspace.

To run the repeatable demo in fresh browser storage, use a second terminal in the checkout:

```powershell
$env:RENT_LEDGER_URL = 'http://127.0.0.1:4173'
npm.cmd run test:browser
node benchmark.mjs
```

The browser check drives the running app in a fresh, headless Microsoft Edge profile. With RENT_LEDGER_URL unset, it starts its own loopback server on an available port. Set `EDGE_PATH` to a Chromium executable if Edge is installed elsewhere. It saves screenshots and the checked CSV to `test-results/`. Set `SCREENSHOT_DIR` to an outside folder to keep verification evidence separate from the checkout. The application itself has no network or package dependencies at runtime.

## Two-minute review

1. Open **Review** for July 2026. Market Street is $500 over and Mill House is $500 under. Select Market Street to see $9,500 due under Amendment 1 §2 and $10,000 allocated from journal row 3. Choose **Open lease**, review the fictional source excerpt, then review and confirm its July term.
2. Under **Import payments**, download the sample CSV template and choose that same file. Inspect the preview and apply it. Repeat the import to see the existing transaction skipped.
3. In **Payments**, open the $5,000 unallocated signing payment. Select September 2026 for Harbor Annex and save. In **Review**, choose September 2026 and open Harbor Annex. The August 22, 2025 signing payment settles the thirteenth month under §3.2. To correct an allocation, replace its month or split the original total across multiple months.
4. Use **Backup** to download the workspace. Reload, then restore the file. Return to **Review** and **Export report**. The CSV reflects the active month, location and review filters.

For your own schedule choose **Leases → Add location and lease**, then enter and confirm dated terms with a clause reference. Each unique location ID identifies one location/lease schedule. Use distinct IDs for separately tracked leases. Schedule gaps remain unresolved.

## CSV import

```csv
transaction_id,location_id,payment_date,amount,charge_type,service_month
SIGN-5000,ANNEX,2025-08-22,5000.00,base,
```

All six headers are required. Amounts are positive USD decimals with at most two decimal places. Dates use YYYY-MM-DD. The optional service month uses YYYY-MM and must fall within that lease. Types are `base`, `cam`, `tax`, `percentage` and `other`. A base row with a service month starts fully allocated to that month. A blank month stays unallocated. Excluded charges with a blank service month appear in their payment month. The import retains transaction ID, date, original service month, amount, filename and physical CSV row number.

The preview identifies invalid rows and duplicate IDs. One invalid row rejects the batch. A matching previously imported ID is skipped, including after allocation corrections. Conflicting reuse of an ID or repeated IDs within one file require correction.

## Calculation and storage

Variance is allocated base rent less expected base rent. Explicit free rent is a confirmed zero. Missing dates or terms yield an unknown expectation and variance. Unallocated base cash makes the location's results provisional. The location-wide unallocated figure repeats on its monthly report rows. Count it once per location. The report includes JSON-formatted evidence columns containing dated terms, source transactions and allocation amounts.

Monthly rates and allocations use integer cents. Proration keeps exact fractions until the monthly obligation is rounded half up to cents. Actual-days uses the calendar month length. For partial lease months fixed-30 uses occupied days divided by 30, capped at one. A lease covering a full month distributes that month's rate across dated terms in proportion to actual calendar days. The audit benchmark applies its separate historical convention.

Changes save in the browser's local storage after validation. Backup JSON includes all original records and current assignments. Restore checks the complete backup before replacement. An invalid file leaves the saved data intact. If a location disappears on restore, its filter returns to All locations. Idle tabs refresh when the workspace changes. An open form based on old data must be reopened or reloaded before saving. Clearing browser data removes locally saved changes. CSV export is a review report, while backup JSON supports reopening the complete workspace. This version supports manual fixed base-rent schedules in USD, explicit waivers and separately classified ancillary charges. It does not calculate variable charges, credits or refunds.

A charge dated outside its lease with no specified service month stays visible as an excluded payment. Its base expectation and variance are blank. Reports prefix spreadsheet-sensitive user labels with an apostrophe. JSON backups preserve the original labels. Built-in excerpts require an identified sample source. Older backups without that reference retain their confirmed terms and clause references.

## Evidence

- [Historical source and page correction](fixtures/SOURCE.md) and [commercial expectations](SPEC.md)
- [Independent review and corrective verification](docs/STEP6-REVIEW.md)
- [Milestone checks and handoff](PROGRESS.md)
- [July offsetting exceptions](docs/screenshots/offsetting-exceptions.png) and [September prepayment trace](docs/screenshots/month-13-prepayment.png)
