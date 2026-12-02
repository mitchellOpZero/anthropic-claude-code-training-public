# Payments export

Downloads the payments table as CSV, honouring the active filters and covering every matching row, not one page.

## Sub-features

- **On `main`:** the Export button is a plain link to `/api/payments/export?<filters>`. Every column, current filter only, file named `payments-<date>.csv`.
- **With NWP-101 (branch `NWP-101-export-options`):** the button opens a dialog to choose columns (card last four off by default) and scope (current filter or all payments), with row counts. The file is named `payments-<scope>-<date>.csv`.

## How to get to it (user POV)

1. Open `/payments`, set any filters.
2. Press **Export** at the top right. With NWP-101, pick columns and scope, then **Download CSV**.

## Driving it with the harness

No journey yet. Headless Chrome does not save downloads by default, so prove the file through `page.evaluate` with `fetch(<the link's href>)` and read `content-disposition` and the body. On NWP-101 take the href from `[role=dialog] a[download]` after setting the options through the dialog.

Proof: the header row lists exactly the chosen columns in order, the row count equals the count shown in the dialog, and the filename carries the scope and the UTC date.

## Gotchas

- Which behaviour you get depends on the branch being served. `bin/doctor.mjs` prints the branch.
- On NWP-101, unknown or empty `columns` and unknown `scope` return 400 with a JSON `error`.
- Amounts are formatted with a currency symbol and thousands separators, so large amounts are quoted cells.
