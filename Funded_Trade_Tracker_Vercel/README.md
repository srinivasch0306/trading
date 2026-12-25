# Cloud Demo Trade Tracker — multiple account lifecycle

One personal journal across laptop, phone and incognito. No email field, registration form or user-facing signup. A single dedicated Supabase Auth user is configured once, then unlocks the journal with its private password. The browser never stores the raw access code in the codebase. Use a **strong access code of at least 12 characters** (ideally 16+ random characters or a long random passphrase), not a four- or six-digit PIN. This is important because the Vercel URL is public.

## Updating an already configured cloud tracker (read first)

1. In the same Supabase project used by your current website, open SQL Editor and run the full included `supabase/schema.sql` **before updating the website**. This adds the account lifecycle columns with an active default for all existing accounts, creates the database safeguard for new/reopened trades on breached accounts, and retains every existing account and trade. There is no table drop or data deletion. The script is also valid for a fresh project.
2. Open the new `public/index.html` and copy only your current public URL, publishable key and owner email into its TRACKER_CONFIG section. Never put the private access code in source.
3. Replace the old `Funded_Trade_Tracker_Vercel/public/index.html` in your GitHub repository, then commit. Existing Vercel settings remain unchanged.

## Account lifecycle

- Click **New account** for each new challenge or demo account. Each new account has its own original balance, limits, purchase date, account ID and independent trade history. Use recognizable names such as FundingPips #01, #02, etc. The app paginates account and trade queries instead of imposing a small history cap, subject to Supabase plan/database limits.
- Select or open the **All accounts** list to find active and breached accounts. It shows purchase date, starting amount, status and separate active/breached counts. View any account to see its detailed balance, realized P&L, loss limits and trade history.
- Mark an account **breached** manually when your firm or demo rule has failed. This preserves account data and blocks new or reopened trades for that account both in UI and at the database. You may still close its already-open trades and review or manually delete a mistaken trade. **Restore active** is available if you marked a breach by mistake.
- Create a new account after marking a breach; its P&L starts from zero, and the previous account's P&L remains on its own account. No records are automatically deleted. The app does not automatically mark accounts breached because it has no live funded-account rule or floating-equity feed.
- The manual Refresh button was removed. The app loads cloud data on unlock, after writes, when the browser returns to the page, and every 60 seconds while visible (skipping open dialogs/mutations). New records from another device appear on the next automatic sync. Internet connection and successful Supabase authentication are required.

## One-time Supabase setup (only for a new project)

1. Open https://supabase.com/dashboard and create a project, if you do not already have a project for this tracker. Keep the database password private.
2. Open SQL Editor. Run all of `supabase/schema.sql`. It creates `funded_accounts` and `funded_trades` and enables owner-only Row-Level Security. If the original schema is already installed, this same script is intended to be rerunnable. Do not turn off RLS.
3. In **Authentication > Users**, create the one dedicated journal user using **Add user > Create new user**, with an email alias you own and a strong password of at least 12 characters. Auto-confirm that dedicated user, if prompted. Its password is your private access code. Do not set your actual personal/prop-firm password as the code and do not share it. Keep a record in a password manager.
4. In Authentication settings, keep email/password authentication enabled and disable **Allow new users to sign up** after creating the journal user. Set a minimum password length of 12 or more if available. No signups are implemented on the website. For existing projects, make sure disabling signup will not affect unrelated apps; a dedicated project is preferable.
5. In Supabase's project Connect/API Keys panel, copy the project URL and the **publishable** key. Do not copy a secret or service-role key. The browser must use only a public key. The supplied SQL enforces ownership server-side.
6. Open the included `public/index.html`. Search for TRACKER_CONFIG and edit the three public settings:
   ```js
   const TRACKER_CONFIG = {
     url: "https://YOUR_PROJECT.supabase.co",
     key: "YOUR_PUBLISHABLE_KEY",
     ownerEmail: "YOUR_JOURNAL_EMAIL"
   };
   ```
   Use the exact email alias created in step 3. This email address will appear in public HTML, so use a dedicated alias that you are comfortable exposing. **Never add the access code to this file.** Only enter the code in the website's unlock field. No secret key or admin credentials belong in GitHub.

## Update the existing Vercel project

Your GitHub repository already contains `Funded_Trade_Tracker_Vercel/public/index.html`.

Replace that single file with the newly configured `public/index.html` from this ZIP, commit, and wait for Vercel to finish the production deployment. Existing `config.js`, old JS, or styles files are not used by the new page. The file is self-contained except for the pinned Supabase SDK CDN.

No change to repository connection or Root Directory is necessary:
- Repo: `srinivasch0306/trading`
- Root Directory: `Funded_Trade_Tracker_Vercel`
- Framework: Other
- Build command: `echo Static website`
- Install command: `echo No dependencies` (or default)
- Output directory: `public`

If creating a new repository instead, use the files in this ZIP at the root of that repo. The ZIP includes a compatible vercel.json. Do not upload a ZIP file as a website.

## Test before using real records

1. Open production URL. The calculator works even when locked.
2. Enter your private access code and click Unlock. Wrong passwords must fail. The private trade journal should appear only on successful unlock.
3. Create a demo account with $5,000 starting balance, 10% max loss, and 5% daily loss. Set your actual desired limits and fixed server reset timezone.
4. Select XAUUSD with entry 2650, SL 2645, TP 2660, risk $50. Assuming 100 oz/lot, the expected calculation is 0.10 lots, $50 modeled SL loss, $100 modeled TP profit.
5. Save as open trade, mark TP and confirm. Realized balance should be $5,100, total return +2%. The P&L should be shown as estimated unless you supply actual net P&L.
6. On a new laptop, incognito window, or phone, open the same production URL and enter the same code. You should see the same account, trade and balance. Wait for the next automatic sync (up to about 60 seconds while the page is visible) or return focus to the page. There is no realtime push synchronization.
7. Mark the first account breached; verify its history remains visible and a new trade is blocked. Create another $5,000 demo account and verify its balance is $5,000, with the first account still listed separately.
8. Click Lock journal. This signs out that browser session. If using a shared device, lock it and do not let the browser remember the private access code.
9. Check Supabase Table Editor: the account and trade should be present. Verify row-level access with another test user (temporarily created manually by the project owner): it must not be able to read or alter the owner's rows directly through the API, and anonymous queries must fail. Remove the test user when finished.

## Important limitations

- The cloud database is persistent and shared across devices after successful authentication, but the project must stay available; data may be removed if the database is deleted. Backups depend on your Supabase configuration/plan. A session may be stored on a browser until it is locked, expires, or its site data is cleared. Clearing browser data does not delete cloud records.
- This cloud version does not automatically copy records from the previous IndexedDB-only local demo; old browser-only records remain in that original browser/profile if still available.
- Only the designated owner email is used by the app. Supabase Auth verifies the code. The database enforces owner-only access via RLS, independent of the website controls. No custom four-digit PIN or client-side-only password check.
- The app assumes USD accounts, illustrative instrument contracts and 0.01 lot steps; verify your MT5 Symbol Specification. Gold reporting pip $0.10/tick $0.01, typical forex 0.0001/JPY 0.01, BTCUSD and NAS100 assume 1 unit per lot. Cross-currency exchange values are manually provided where needed. No actual trading or live price/MT5 connection.
- Daily/overall loss limits are static initial-balance amounts using realized net P&L, not floating equity or official prop-firm compliance. Record actual net P&L if costs or fills differ.
- Twelve calculation and account lifecycle unit tests pass. The standalone HTML also passes JavaScript syntax/DOM ID checks. Real browser authentication, SQL migration/trigger execution, data isolation, DB connectivity and cross-device synchronization have not been live-tested; complete the checks above with your configured project.

## Files

- `public/index.html`: complete standalone app; replace this in your existing repository.
- `supabase/schema.sql`: run once in Supabase SQL Editor.
- `public/core.mjs` and `tests/core.test.mjs`: independent calculation tests, source mirrored inline in the HTML. Run `node --test tests/core.test.mjs`.
- `vercel.json`: build config for a fresh project.

Official references: https://supabase.com/docs/guides/auth/passwords, https://supabase.com/docs/guides/getting-started/api-keys, https://supabase.com/docs/guides/database/postgres/row-level-security.
