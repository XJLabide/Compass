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

Show **Spending Breakdown** as categories ranked by amount and share of total expenses. Let the user switch between the ranked bar view and a pie chart of the same category totals. Both views show amounts and percentages and link each category to its transactions. Add an income versus expenses line chart with cumulative daily totals through the selected month. Keep weekly spending and the three largest category changes against the equivalent period last month. Show a comparison only when the previous period has recorded transactions. A category, week, comparison, or transaction should link to the matching transaction list. Include a short recent transaction list with a link to All transactions.

Show active scheduled fees due soon in a distinct **Upcoming fees** section. Fees are expected payments and must not be counted as recorded expenses until the user logs a transaction.

## Annual

The year selector defaults to the current year. For an unfinished year, label the period **year to date** and compare it with the same dates in the prior year.

Show annual income, expenses, and net cash flow; an income versus expenses line chart of monthly totals; month-by-month net cash flow; top spending categories by amount and share; the largest category changes against the comparison year when it has records; and active recurring fee commitments as a separate expected-payment figure. Months without recorded transactions appear as missing history, not zero cash flow. A chart selection or category should open the underlying records.

## Projection

Projection starts from the user's total current financial position: account balances, debts, and the current value of portfolio holdings in the reporting currency. No individual account is assumed. The user can set an optional financial target and edit the expected monthly net cash flow. Show a 12-month line chart with lower, middle, and upper paths at 80%, 100%, and 120% of the monthly change, plus 3, 6, and 12 month values and an estimated time to target when the change is positive.

Suggest monthly net cash flow from the previous three completed months only when all three have transactions. Otherwise leave the assumption empty and ask the user to enter it. Do not show a numerical projection if the full current financial position or monthly assumption is unavailable.

Projection is a planning aid, not a promise. It assumes steady monthly net cash flow and holds investment values flat. It does not model future returns, market losses, interest, inflation, or unlogged transactions. Scheduled fees remain visible as upcoming obligations and are not silently deducted twice. No historical account or net-worth balance is inferred from income minus expenses.

## Data and calculation rules

- Use each transaction's `localDate`, `kind`, `amountMinor`, `currency`, and `category`.
- Keep income and expense categories separate; only expenses contribute to spending by category.
- Compare partial periods with equal-length periods. A new category with no comparison-period spending is labeled **New**, not assigned an infinite percent change.
- Scheduled fees are sourced from active recurring fee records. One-time Pay Later reminders appear as due soon when their due date falls in the selected window, but are excluded from recurring monthly commitments.
- Convert mixed-currency values to the user's reporting currency using the Finance quote endpoint's current exchange rates. Identify conversion as current-rate reporting; historical FX rates are not available.
- Projection uses all available account balances and portfolio holdings. Missing prices or exchange rates make the starting position unavailable; do not silently omit assets.
- Data coverage appears with the product's existing outline icons: first recorded transaction, months with records, and whether a comparison or historical projection basis is available.
- Missing or unavailable data should be labeled; do not substitute invented values.
- Respect the Finance privacy setting when displaying amounts.

## Out of scope for the first version

- Historical net-worth or account-balance charts. The app does not yet store balance snapshots.
- Merchant analytics. Transactions do not have a structured merchant field.
- Guaranteed savings dates, investment returns, or automated financial advice.
- Counting a scheduled fee as a transaction or counting cash-flow surplus as confirmed savings.
