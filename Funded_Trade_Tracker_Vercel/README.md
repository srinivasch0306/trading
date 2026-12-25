# Funded Trade Tracker

A Vercel-ready static app with a real Supabase PostgreSQL database and email/password login. Accounts and trades are saved in the database, not browser local storage. The Supabase SDK may store the authentication session on the current device.

## 1. Set up the database (one time)

1. Create a project at https://supabase.com/dashboard.
2. Open the project's SQL Editor, paste all of `supabase/schema.sql`, and run it.
3. Get the project's URL and **publishable key** (or legacy **anon** key) in the project's Connect/API Keys panel.
4. In `public/config.js`, replace the two placeholders with that URL and key. **Never use a secret or service_role key in web code.**
5. In Authentication, enable email/password sign-in. You may create your own user from the app or from the dashboard. If email confirmation is enabled, confirm the email before signing in. For a private personal deployment, disable new signups after creating your own login.

The SQL creates two tables, their validations, indexes, and Row-Level Security policies. Authenticated users can access only their account records and the trades belonging to those accounts. No anonymous access is granted. The browser never needs an admin key. Before storing real data, verify the policies with two test logins: a second user must not see or modify the first user's accounts/trades. This package has not been tested against a provisioned Supabase project.

## 2. Deploy to Vercel

1. Extract this ZIP and put the contents into a GitHub repository (with the modified public config).
2. Import the repository in Vercel. Use the Other/no-framework preset, root directory at the repository root, and output directory `public`. The supplied `vercel.json` sets the static build/output.
3. Deploy. In Supabase Authentication > URL Configuration, set the Site URL to the production Vercel address and allow that address for email redirects.
4. Open the website, create your login, confirm email if required, and sign in.

The page loads a pinned Supabase JavaScript SDK from jsDelivr and needs an internet connection. If you open the app without configuring the DB, the pip calculator works but saving is disabled. To preview on your own PC without deploying, run `python -m http.server 8000 --directory public`, then visit http://localhost:8000. Use a local redirect allowlist if testing email confirmation.

## 3. Everyday workflow

- New account: name, original USD balance (e.g. 5000), purchase date, maximum loss, daily loss, and server timezone. Choose percentage or dollar amount independently for each limit. No prop-firm limits are hardcoded.
- Trade calculator: pick instrument, enter entry, SL, risk, and optionally TP. Non-USD crosses require the USD value of the quote currency. The app calculates direction, pips/points, lot size, modeled loss and target profit. Lot size rounds down to 0.01 increments, capped at 100 lots using example specs.
- Once you've entered the trade yourself in MT5, click **Save as open trade**. This records the calculated lot and instrument assumptions; it does not place any order.
- When the trade ends, click **SL**, **TP**, or **Close**. The app pre-fills the saved price where available. Enter exit price if no TP was recorded, or enter the actual MT5 net profit/loss in dollars. You may adjust the closing date/time. Confirm to store it. Actual net P&L overrides the estimate. Reopen or delete a mistaken record using the history table.
- The account panel automatically calculates balance, realized P&L percentage, win rate, daily/overall loss room, and planned open risk. Use account selector for multiple prop accounts. Refresh after updating on another device. Limits can be edited using **Limits**; initial balance/purchase date are fixed after creation.

## Calculation rules and limitations

- Account balance = initial balance + sum of closed trade net P&L. Total return % = net P&L / initial balance × 100. Win rate = positive realized trades / all closed trades; breakevens count in denominator.
- Daily net P&L is the sum of closed P&L for the current server calendar day, using the selected fixed UTC offset. Adjust the offset when your firm's server changes it; historical daily grouping then also changes. It does not capture prior daily equity breaches.
- Both loss allowances are static amounts based on original balance (or a dollar amount). Remaining room = allowance + corresponding realized net P&L, including realized profits. Zero or negative is flagged. This is deliberately a simple journal model, not trail-based or high-water-mark drawdown, floating equity, start-of-day equity, payout/withdrawal, partial exits or prop-firm compliance. Realized profits may not expand the actual firm's limits. Open planned loss is displayed separately and only used for a conservative warning before saving.
- Instrument contract sizes, lot increments, ticks, and reporting units are illustrative, inherited from the calculator. For standard FX: 100,000 units/lot, pip 0.0001 (JPY 0.01); XAUUSD 100 oz/lot, reporting pip $0.10, tick $0.01. BTCUSD and NAS100 assume 1 unit per lot and use $1 / 1 index point as reporting units. Gold pip conventions and CFD specifications vary. Check MT5 Symbol Specification for each account, particularly indices, silver and crypto. Change PRESETS in core.mjs if necessary.
- USD is assumed as account currency. For a USD-base FX pair, the loss conversion uses the stop price and the modeled exit P&L uses the actual entered exit price. For other non-USD crosses, the conversion uses the rate entered at trade calculation and stored with the trade; use actual net P&L upon closing when rates change. No live FX feed.
- The estimator uses the calculated lot size. If your execution lot differs or you have spreads, commissions, slippage, swapped currency rates, or overnight fees, record the actual MT5 net P&L (including costs) instead. No execution integration or automatic SL/TP detection.
- No complete broker/funded-account rule verification or investment recommendation is implied.

## Checks

```sh
node --test tests/core.test.mjs
node --check public/app.mjs
```

Nine calculation tests cover gold, forex, JPY, crosses, BTC, indices, rounding, account limits and daily reset. JavaScript syntax and HTML DOM IDs were checked. Live Supabase login, database operations and Vercel deployment still need to be verified with your own provisioned project.

Official documentation:
- https://supabase.com/docs/guides/getting-started/api-keys
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/reference/javascript/initializing
- https://vercel.com/docs
