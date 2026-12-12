# Finance Insights

## Purpose

Insights helps a person understand where money went, how that changed over time, and what their current savings pace could mean for a goal. It belongs beside Spending, Budget, Accounts, Investments, and Net Worth in the Finance area.

The feature has three views: **Monthly**, **Annual**, and **Projection**. Each view uses real finance records and lets the user open the transactions or scheduled fees behind a figure.

## Monthly

The month selector defaults to the current month. For a past month, show the whole month. For the current month, compare the elapsed dates against the same dates in the prior month.

Show four summary measures:

- **Income**: recorded income in the selected period.
- **Expenses**: recorded expenses in the selected period.
- **Net cash flow**: income minus expenses.
- **Budget remaining**: active budget amount minus expenses, only when the selected month overlaps the active budget period; otherwise show that no budget is set for this month.

Show spending by category as ranked amounts and shares of total expenses, weekly spending for the month, and the three largest category changes against the equivalent period last month. A category, week, comparison, or transaction should link to the matching transaction list. Include a short recent transaction list with a link to All transactions.

Show active scheduled fees due soon in a distinct **Upcoming fees** section. Fees are expected payments and must not be counted as recorded expenses until the user logs a transaction.

## Annual

The year selector defaults to the current year. For an unfinished year, label the period **year to date** and compare it with the same dates in the prior year.

Show annual income, expenses, and net cash flow; month-by-month cash flow; top spending categories by amount and share; the largest category changes against the comparison year; and active recurring fee commitments as a separate expected-payment figure. A chart selection or category should open the underlying records.

## Projection

The user chooses a savings or emergency account, a target amount, and a monthly contribution assumption. Show the account's current balance, a 3, 6, and 12 month estimate, and an estimated time to target when the contribution is positive. Show lower, middle, and upper contribution scenarios at 80%, 100%, and 120% of the assumption. The monthly contribution defaults to the average net cash flow from the last three completed months when data is available, and remains editable.

Projection is a planning aid, not a promise. It assumes a steady monthly contribution and no investment returns, inflation, or unlogged transactions. Scheduled fees remain visible as upcoming obligations and are not silently treated as savings contributions. No historical savings balance is inferred from income minus expenses.

## Data and calculation rules

- Use each transaction's `localDate`, `kind`, `amountMinor`, `currency`, and `category`.
- Keep income and expense categories separate; only expenses contribute to spending by category.
- Compare partial periods with equal-length periods. A new category with no comparison-period spending is labeled **New**, not assigned an infinite percent change.
- Scheduled fees are sourced from active recurring fee records. One-time Pay Later reminders appear as due soon when their due date falls in the selected window, but are excluded from recurring monthly commitments.
- Convert mixed-currency values to the user's reporting currency using the Finance quote endpoint's current exchange rates. Identify conversion as current-rate reporting; historical FX rates are not available.
- Savings projection uses the selected account's current balance in its own currency and converts display values to the reporting currency when rates are available.
- Missing or unavailable data should be labeled; do not substitute invented values.
- Respect the Finance privacy setting when displaying amounts.

## Out of scope for the first version

- Historical net-worth or account-balance charts. The app does not yet store balance snapshots.
- Merchant analytics. Transactions do not have a structured merchant field.
- Guaranteed savings dates, investment returns, or automated financial advice.
- Counting a scheduled fee as a transaction or counting cash-flow surplus as confirmed savings.
