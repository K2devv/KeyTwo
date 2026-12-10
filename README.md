# KeyTwo — personal finance coach

A dark, card-based personal finance dashboard in Philippine pesos (₱). Runs entirely in the browser: no account, no server. Data is saved in this browser's IndexedDB, and the app installs and works offline. There are also **Android and desktop apps** (same code, see below) and a free, on-device **Coach** that answers money questions.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173 (Vite picks the next free port if taken)
npm test         # unit tests (logic) and UI tests (jsdom)
npm run e2e      # build, then end-to-end tests in a real browser (Playwright; uses Windows' Edge locally)
npm run lint     # oxlint
npm run check    # lint + type-check + tests, as CI runs them
npm run build    # type-check + production build into dist/
npm run preview  # serve dist/ (the offline service worker only runs in this production build)
npm run android:sync  # build and copy into android/ (then `npm run android:open` for Android Studio)
npm run desktop       # build and open the desktop app
npm run desktop:build # build the installer for this computer into release/
```

### Android app

`android/` is a Capacitor project that wraps the same web build. You don't need Android Studio: the **Android app** workflow (`.github/workflows/android.yml`) builds an installable APK on GitHub. Run it from the Actions tab and download `KeyTwo-android` from the run's Artifacts, then open the APK on your phone (allow installing from your browser or Files app when asked). In the app, KeyTwo shows up in the share sheet for texts and images. The workflow also runs the Android unit tests (`./gradlew testDebugUnitTest`).

Home-screen widgets: **left to spend** (with a + button), **next bill**, **savings goal** progress and a 1×1 **quick add**. Updates install from inside the app: Settings → App updates downloads `KeyTwo.apk`, checks its SHA-256 and opens Android's installer (the first time Android asks to allow KeyTwo to install apps).

### Releases and downloads

Push a version tag (`git tag v0.4.0 && git push origin v0.4.0`) and the **Release** workflow (`.github/workflows/release.yml`) builds every app and publishes a GitHub Release with fixed file names (`KeyTwo-Setup.exe`, `KeyTwo-arm64.dmg`, `KeyTwo-x64.dmg`, `KeyTwo.AppImage`, `KeyTwo.apk`) and a SHA-256 file for each. The download page at **/download** (`public/download/index.html`) links to the newest of each. The Android APK is signed with KeyTwo's own release key, so new versions install over the old one; the key is kept out of git, see `signing/README.md`. The repository (or the one named by the `RELEASE_REPO` variable) must be public for the download links and update checks to work.

### Desktop app

`desktop/main.cjs` is an Electron app that shows the same build from its own `app://keytwo` address, so its data is separate from the browser's. The **Desktop app** workflow (`.github/workflows/desktop.yml`) builds a Windows installer, a macOS .dmg and a Linux AppImage; download them from the run's Artifacts. The desktop app checks the GitHub Releases for new versions (`desktop/updates.cjs`); on Windows it downloads the installer, checks its SHA-256 and installs it. They aren't code-signed yet, so Windows shows "Windows protected your PC" (choose *More info* → *Run anyway*) and macOS needs right-click → *Open* the first time. The Release workflow signs (and notarizes on macOS) as soon as certificate secrets are added; see *Desktop code signing* in `signing/README.md`.


## Screens

- **Home**: a four-step **first payday setup** for anyone with no planned income yet; **repeating charges KeyTwo spotted** (Netflix, rent, salary) with one tap to schedule them; in the first week of a month, **last month's milestones** (debt paid off, goal reached, no-spend streak, share saved). On Android, **captured payments** from GCash, Maya and bank notifications waiting for one tap to add; reminders (bills due today or overdue, debts due soon, overdue backup), **quick add** (one-tap favourites), net balance with a 30-day trend, next income, next due bill, days left in the pay cycle, available and daily budget, wallet stack, recent activity, the **payday forecast** (“Will I make it to payday?”), **insights**, budgets & goals and the emergency fund at a glance, month overview.
- **Wallets**: net worth (assets − liabilities), wallet cards (hold to drag and reorder), grid/list view, filter, archive. Each card shows its type (Bank account, Debit card, Credit card, E-wallet, Cash, Investment, Asset) and, when chosen, the bank / e-wallet / card issuer's logo. Wallets can hold **another currency** (USD, JPY, AED…) and show their peso value.
- **Wallet detail**: one wallet's balance, monthly in/out, upcoming items and history. **Check balance** records the difference from your bank app as an adjustment; investments and assets get **Update value** and, for time deposits, the estimated value at maturity. Credit cards with a billing cycle also show the last statement balance, what is still due and installments still to be billed.
- **Transactions**: History, Upcoming and **Calendar** tabs, with search (payee, note, wallet, amount or #tag), filters (including tag and a custom date range) and **Select** for editing many at once (category, wallet, tag, delete, with one Undo).
- **Income**: the **payslip estimate** (SSS, PhilHealth, Pag-IBIG and withholding tax from a monthly salary, with one tap to schedule the pay), the **13th month** planner (tax-free up to ₱90,000, with a suggested split into emergency fund, debts, goals and spending), paydays, income by source, history.
- **Plan**: **budgets** per category, monthly or **per pay cycle**, with optional **rollover** (warnings at 80% and when over); the **emergency fund** meter and **savings goals** (linked to a wallet or tracked by hand, with a per-payday amount to set aside and a **what-if slider**: how much sooner an extra amount per payday gets you there, and what the deadline needs); **payday envelopes** (pay-yourself-first: split each pay into envelopes, savings first); **debts & loans** (*utang*) both ways with partial repayments, **loans with interest** (diminishing or add-on, with the full payment schedule) and **card installments**. Money someone owes you has a **“you owe me” reminder**: a friendly message and an image card to send by SMS, Messenger or any app (also in barkada split and the business *listahan*).
- **Reports**: **the year ahead** (month-end balance for 6 or 12 months from planned pay, bills, card payments, installments, loans and everyday spending, with the 13th month), **net worth over time** (1 year, 3 years or all, with a table view), month vs month by category, a year view, **spending by tag**, top payees and a six-month category trend.
- **Coach**: ask about your money in your own words, English or Taglish (“Can I afford ₱15,000?”, “aabot ba hanggang sahod?”, “how should I split my 13th month?”). It answers on the device from your own numbers (pay cycle, budgets, bills, emergency fund, debts, goals) with a verdict, the figures behind it and a tip. Free, offline, nothing sent anywhere. **Smart replies** (optional) add a small AI model that runs on the device (Qwen 3.5 through WebLLM and WebGPU; Light ≈ 600 MB or Better ≈ 1.4 GB download, once): it answers questions the built-in Coach doesn't know and advice questions ("paano…", "how can I…") from a summary of your finances, in simple English, with KeyTwo's own figures shown underneath. Sentences with a peso amount KeyTwo never gave it are removed. It needs a device with WebGPU (recent Chrome/Edge, the desktop app, newer Android phones).
- **Tools**: **KeyTwo Wrapped** (your year in money as shareable cards and an image with no peso amounts), payday routine, weekly digest and unusual-spending alerts, subscriptions and price increases, the **debt payoff planner** (snowball vs avalanche, debt-free date, interest saved), **ipon challenges** (52-week, ₱50 coin and no-spend streaks with badges), sinking funds, **barkada split**, **paluwagan**, wishlist and price watch, credit card helper, net-worth goal, remittances, then-vs-now prices, **SSS, PhilHealth and Pag-IBIG** (contributions for employed and self-employed, MP2 projection, salary loans), freelancer tax (8% vs graduated, BIR deadlines), **small business** (business wallets apart from personal, sales vs costs vs what was taken home, the *listahan* of customers' utang, cash count), **OFW mode** (salary abroad in pesos, the cheapest way to send, the family's budget) and the shared household budget, with a **read-only household link** (budgets, this month's bills and goals, optionally behind a PIN) for someone at home who doesn't keep the books. **Monthly mini-Wrapped** shows each month's milestones as a shareable card.
- **Settings**: **Wi-Fi sync**, **cloud sync** (an encrypted file in Google Drive, OneDrive or Dropbox for devices on different networks), **auto-capture** (Android), **app updates** (desktop and Android), the **error log**, between the desktop app and the Android app, name, theme, **language** (English or Filipino), hide balances, **app lock** (PIN, plus fingerprint / face unlock where the device supports it), **automatic backups** to a folder, password-protected backup and restore, **CSV export and import**, bill notifications, **calendar export**, low-balance warning, install the app, **categories** and **auto-category rules**, favourites, exchange rates, demo data, reset.

## Interactions

- **Pages** slide in tab order using native View Transitions; wallet cards morph from the list into their detail page.
- **Long-press** (touch) or **right-click** a transaction for Edit / Duplicate / Mark paid / Delete.
- **Pull down** at the top of a page on a phone to refresh.
- **Phones** get an on-screen number pad for amounts and vibration feedback (where the device supports it).
- **Undo** appears on every delete, archive, skip and CSV import.
- **The Add form** suggests payees you've used before and fills their usual category (your auto-category rules come first). It can split one receipt across categories, split a bill with friends (their shares become money they owe you), add tags and receipt photos, note a foreign-currency receipt and save the entry as a favourite.
- **Mark paid** opens a short form so a bill that varies (electricity, water, a card payment) can be recorded with the amount, date and wallet actually used. Future occurrences keep the planned amount.
- **Say it**: in the Add form, the mic button takes a spoken entry in Taglish or English (“Gastos 150 sa jeep”, “sweldo 25 thousand kahapon”) and fills the amount, type, payee, category, wallet and date. On Android it uses the phone's speech recognizer (offline where available); in Chrome and Edge, the browser's.
- **Paste a bank text**: in the Add form, *Paste a bank or e-wallet text* reads an SMS or e-mail (GCash, Maya, BDO, BPI and the like) and fills in the amount, type, payee, wallet, date, category and reference number, and warns about declined payments.
- **Share to KeyTwo**: share a bank text or a receipt photo from another app (installed web app on Android, or the Android app) and the Add form opens already filled in.
- Everything respects the OS "reduce motion" setting.

## Design system ("Evergreen")

**The mark** is the numeral 2 drawn as a key: a ball terminal and bowl for the bow, the diagonal for the shaft, and the baseline as the blade with two gold teeth. Deep green `#123a1f`, ivory `#efe6cf`, gold `#d6ad5c`. Its geometry lives in `src/components/layout/Logo.tsx` (`LOGO`) and `public/favicon.svg`; `node scripts/make-icons.mjs` redraws every icon and splash screen from it.

Colour tokens live in `src/index.css`; the timing tokens (`--dur-*` in CSS, `SNAPPY` / `GENTLE` springs in `src/lib/motion.ts`) are 150 ms press, 250 ms UI and 400 ms page.

- Green (`accent`) is the brand colour and is used for actions, selection and income. Charts use green for income and violet for expenses, a pair that passes the colour-blind validator.
- Light-mode text colours meet WCAG AA on every surface.
- **Motion:** this is the lively version, where intros replay on every visit and the ambient loops run (clouds, sun, sheen, mascot). For the calmer "intros on first visit only" behaviour, set `MOTION_BUDGET = true` in `src/lib/session.ts`.
- **Phones:** panels skip the backdrop blur and the background stays still, for performance.
- **Premium touches:** a cursor spotlight on panels (mouse only, `useSpotlight`), soft film grain, lit primary buttons, smaller centavos on headline figures (`<Money fine>`), blur-in entrances and scroll reveals (`InView`), and page transitions with a touch of depth. All of it respects reduced motion.
- **Figures** use three sizes: `.num-xl`, `.num-lg` and `.num-md`.

## How the numbers work

- Amounts are stored as integer centavos.
- Balances are always computed from each wallet's opening balance plus its transactions, never stored. Editing or deleting a transaction can't leave a balance wrong.
- Credit wallets go negative as you spend. Card shows *available credit*; the used amount counts as a liability.
- **Planned items** ("Schedule as upcoming") don't touch balances until you press *Paid* / *Received*. Recurring ones then roll to the next due date. They can repeat weekly, every 2 weeks, **twice a month** (the 15th and month end, or any day and 15 days later), monthly or yearly.
- The **spending cycle** runs from your last payday to the next planned payday, or to month end if none is planned.
- **Available budget** = cash in non-credit wallets − planned bills and card payments from those wallets due before the cycle ends.
- **Credit card cycle**: set a statement day and due day on a credit wallet and KeyTwo keeps one planned "pay card" transfer sized to the unpaid statement balance. Payments after the statement shrink it; skipping dismisses it for that statement.
- **Debt money** (borrowing, lending, repayments recorded in a wallet) and **balance adjustments** change balances but are not counted as income or spending.
- **Payday forecast**: each spendable wallet's balance is walked forward day by day with every planned bill, card payment, transfer and payday (overdue ones count as today). It warns when a wallet would go below zero or below your warning amount.
- **Budget periods**: “Per payday” runs from one payday of your main income to the next (falling back to the month without a planned payday). With rollover on, each period's leftover (or overspending) since you turned it on carries forward.
- **Splits** count each part in its own category; the transaction's amount is the total.
- **Currencies**: a foreign wallet keeps its own currency (opening balance and each transaction's `native` amount). Every transaction also stores its peso value at the time, which is what income, spending and budgets use; balances and net worth convert at today's rate from Settings.
- **Loans**: diminishing balance uses the standard fixed-payment formula; add-on charges flat interest on the original amount for the whole term. What's left includes interest.
- **Card installments** post each month's charge to the card on its date (charges before the plan was added are assumed to be in your history already).
- **Emergency fund** = cash, bank and e-wallet balances (or the wallets you pick) ÷ average monthly spending over the last three months with spending.
- **Deleting a wallet** removes its transactions. Transfers with other wallets are folded into those wallets' opening balances, so their balances don't change.

## Your data

- Everything is stored in this browser only, in IndexedDB: one record per part of the data and one per month of transactions, so a change rewrites only what changed (older versions' localStorage data moves over on first start; where IndexedDB is blocked, KeyTwo falls back to localStorage). Open tabs stay in sync, and if the browser refuses to save (storage full or blocked) a red banner says so and offers a backup.
- **Backups** (JSON, schema 6) restore everything except the app lock, receipt photos included. Imports are checked thoroughly (wallet references, dates, amounts, repeat settings, splits, currencies) and older v1, v3, v4 and v5 backups are upgraded. Home reminds you when the last backup is more than 14 days old.
- **Automatic backups** (Chrome and Edge on a computer): pick a folder, ideally one your cloud drive syncs, and KeyTwo saves a backup there a few seconds after each change, one file per day, keeping the last 14 days.
- **Using two computers**: pick the same synced folder on both. When the other computer saved newer data, KeyTwo stops backing up and asks whether to load it or keep this device's, so neither copy silently overwrites the other.
- **Password-protected backups** use AES-256-GCM with a key from PBKDF2-SHA256 (310,000 rounds). A forgotten password can't be recovered. For automatic backups only a non-extractable key is kept on the device, never the password.
- **Wi-Fi sync** (desktop app ↔ Android app, same Wi-Fi): in the desktop app, Settings → *Sync with your phone* → *Pair a phone* shows a QR code; in the Android app, Settings → *Sync with your computer* → *Scan code*. The phone then syncs whenever both apps are open: on start, when it comes back to the front, every 3 minutes and shortly after a change. Data travels only over your home network, encrypted (AES-GCM) with the key in the QR code. Changes on both sides are merged item by item (an edit beats a delete); theme, hidden balances and similar stay per device. Receipt photos go along too, a batch at a time. On Windows, allow KeyTwo through the firewall on private networks when asked.
- **Receipt photos** are shrunk and kept in this browser's IndexedDB. **Reading a receipt** fills the total, store and date, and when it lists items in different categories (groceries and shampoo, say) offers to split the entry by category. Photos no transaction uses any more are cleaned up after a day.
- **Calendar export** (.ics) puts bills, paydays and loan payments in your phone's calendar with reminders, so you're reminded even when KeyTwo is closed. Downloading again updates the same events.
- **CSV** export is for spreadsheets (with tags, splits and foreign amounts). CSV and **PDF** import read KeyTwo's own export and most bank / e-wallet statements (PDFs are read on the device with pdf.js, password-protected ones included; the running balance decides money in vs out) (Date plus Amount, or Debit/Credit columns), fills categories from your rules and history, skips rows that are already recorded, and previews everything first.
- The **app lock** keeps people who pick up your device out of the app. Turn on *Encrypt my data with the PIN* and the saved data is encrypted too (AES-GCM, key from the PIN with PBKDF2, each record sealed on its own); a forgotten PIN can't be recovered, so keep a backup. On Android, fingerprint / face unlock works with encryption on: the PIN is kept encrypted by an Android Keystore key that only a strong biometric check can use (adding a new fingerprint to the phone switches it off until it's set up again).
- **Cloud sync**: one device makes a sync key (shown as a code and QR) and a sync file in a cloud-drive folder; other devices join with the code. The file is encrypted with that key, so the cloud service only stores unreadable bytes. Receipt photos travel in the same encrypted file, newest first, up to about 7 MB.
- **Reminders**: the Android app schedules phone notifications for bills, debts, paluwagan rounds and the Monday digest, even when it's closed. In a browser they appear only while the app is open; use the calendar export there.
- **Auto-capture** (Android, off by default) reads only notifications from known money apps and bank texts, never one-time codes, and only offers drafts: nothing is recorded without your tap. It **learns**: when you fix a captured payment's category, wallet or payee before adding it, the next one from the same app and payee comes in already fixed (kept on the device).
- The **error log** (Settings) keeps the last 100 errors on the device, with amounts and names removed, for you to export and send if something breaks.

## Code map

- `src/lib/derive.ts`: all balance, currency, net worth, cycle, budget period and rollover, goal, debt and card-statement math (pure, tested in `derive.test.ts`, `derive.plan.test.ts` and `features.v4.test.ts`)
- `src/lib/forecast.ts`, `src/lib/loans.ts`, `src/lib/insights.ts`, `src/lib/suggest.ts`, `src/lib/ics.ts`: payday forecast, loan schedules and card installments, insights and emergency fund, payee suggestions and rules, calendar export
- `src/lib/crypto.ts`, `src/lib/files.ts`, `src/store/autoBackup.ts`: backup encryption, on-device files (receipts, folder handle) and automatic folder backups
- `src/lib/dates.ts`: recurrence stepping (including twice a month)
- `src/lib/backup.ts`, `src/lib/csv.ts`: backup validation, CSV parsing and import
- `src/lib/reports.ts`: report calculations, including net worth history
- `src/lib/parseMessage.ts`, `src/lib/share.ts`: reading bank texts, and the share target
- `src/lib/payroll.ts`: Philippine payslip deductions, withholding tax, 13th month and bonus split (2025 rates)
- `src/lib/coachEngine.ts`: Coach (topic detection, amount parsing and the answers; tested in `coachEngine.test.ts`)
- `src/lib/native.ts`, `capacitor.config.ts`, `android/`: the Android app and its share-sheet plugin
- `desktop/`: the desktop app (Electron); packaging settings are under `build` in `package.json`
- `src/lib/tools.ts`, `src/components/tools/`, `src/pages/Tools.tsx`: the Tools screens (split, paluwagan, wishlist, tax, cards, digest and the rest; tested in `tools.test.ts`)
- `src/lib/notify.ts`, `src/lib/notifyEffects.ts`: phone reminders, the weekly digest and spending alerts
- `src/lib/receiptOcr.ts`: on-device receipt reading (Tesseract)
- `src/lib/cloudSync.ts`, `src/store/vault.ts`, `src/lib/errorLog.ts`, `src/lib/updates.ts`: cloud sync, PIN encryption, the error log and app updates
- `src/lib/autoCapture.ts`, `src/lib/widget.ts`: Android auto-capture and the home-screen widgets (Java side in `android/app/src/main/java/ph/keytwo/app/`)
- `src/lib/plans.ts`: debt payoff, government contributions and loans, ipon challenges, small business and OFW math (tested in `plans.test.ts`)
- `src/lib/pdfStatement.ts`, `src/lib/voice.ts`, `src/lib/wrapped.ts`: PDF statements, spoken entries and KeyTwo Wrapped
- `src/lib/messages.ts`, `src/lib/i18n.ts`, `src/lib/fil.ts`: interface text. New text is keyed: add it to `messages.ts` (English) and `FIL_MESSAGES` in `fil.ts`, and write `t('key', { name })` (or `useT()` in components); `messages.test.ts` fails when a key has no translation or its `{placeholders}` differ. Older screens still use the dictionary applied as the screen is drawn, which also matches sentences with numbers and names in them (`'{amount} left'`). A third language is another `Partial<Record<MessageKey, string>>` next to `FIL_MESSAGES`.
- `src/lib/recurring.ts`, `src/lib/outlook.ts`, `src/lib/envelopes.ts`, `src/lib/miniWrapped.ts`, `src/lib/household.ts`, `src/lib/receiptItems.ts`, `src/lib/shareCards.ts`: repeating-charge detection, the year ahead, payday envelopes, monthly milestones and goal what-if, the household snapshot, receipt line items, and the image cards
- `src/lib/captureLearn.ts`, `src/lib/bioKey.ts`: auto-capture learning and the Android Keystore fingerprint unlock
- `e2e/`: end-to-end tests (Playwright): first start, every page, tools, Filipino, Mark paid, CSV and PDF import, two tabs editing at once, and PIN encryption (checks the stored data can't be read)
- `src/store/useStore.ts`, `src/store/storeTypes.ts`, `src/store/migrate.ts`: persisted state (schema v6), actions, their types, migrations and cross-tab sync
- `src/store/db.ts`, `src/store/vault.ts`: the IndexedDB records (writes wait until the data has loaded, and only changed records are rewritten) and PIN encryption
- `src/components/transactions/txDraft.ts`: the Add form's checks (amounts, splits, friends' shares), tested apart from the screen
- `vercel.json`: security headers (Content-Security-Policy with no inline scripts, frame blocking, no referrer). Heavy features (on-device AI, receipt reading, PDF statements) load only when used, and the service worker caches them after first use, removing files from older builds
- `public/sw.js`, `public/manifest.webmanifest`: offline support and install; every icon (PWA, Android launcher and splash, desktop) comes from `node scripts/make-icons.mjs`
- `src/components/layout/nav.ts`: sidebar sections; add new screens here
- `src/lib/themes.ts`: wallet card colours
- `src/lib/institutions.ts`: Philippine banks, digital banks, e-wallets and card issuers offered in the wallet form

## Provider logos

Logos live in `src/assets/logos/<id>.png` and are bundled with the app, so they work offline and no third party learns which banks a user has. To add a provider, add it to `src/lib/institutions.ts` and run:

```bash
node scripts/fetch-logos.ts          # downloads logos that are missing
node scripts/fetch-logos.ts --force  # re-downloads all of them
```

The script tries the site's favicons and, when `appId` is set, the provider's Philippine App Store icon, then keeps the largest PNG. Providers with no usable logo show a monogram in their brand colour. Check new logos by eye: an icon service can return a placeholder.

The logos are trademarks of their owners and are used only to identify a user's own accounts. Check each brand's guidelines before shipping the app publicly.
