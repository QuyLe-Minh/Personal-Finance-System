# Finance — Personal dashboard

A private, local-first Next.js / TypeScript application for manually tracking account balance snapshots in multiple currencies. USD, VND, and KRW appear first in the currency picker. The original five accounts remain as editable starter definitions with **empty balance histories**; they are not fixed categories or country limits.

For architecture, data schemas, calculation rules, API contracts, testing, and future maintenance, see the separate [technical report](TECHNICAL_REPORT.md).

## Run on this Mac

```sh
cd /path/to/finance
./scripts/run.sh
```

Open **http://127.0.0.1:3000**. Stop with Control-C. For the optimized production build:

```sh
./scripts/run.sh production
```

The launcher uses the project-local Node runtime in `.runtime/node` when present. On another machine, install Node.js 22.13+ or 24 LTS and run the same script; missing dependencies are installed with `npm ci`. Node 22 was used for verification.

## Pause, stop, or remove the app

**FX updates continue with the browser closed only while the local server is running and the Mac is awake.** Closing the dashboard tab does not stop the server. If you have not started the server, or have stopped it, no scheduled FX requests or updates occur. Your entered balances are always manual; only FX quotes refresh automatically, and converted totals are calculated when needed.

The included launcher runs in your terminal. It does not install a login item, LaunchAgent, cron job, or separate background service, and does not automatically restart after reboot.

### Pause updates / stop the server

In the terminal where you ran `./scripts/run.sh`, `./scripts/run.sh production`, `npm run dev`, or `npm start`, press **Control-C** and wait for the shell prompt. This stops the app and its FX scheduler while keeping your saved data. Stop each instance if you started more than one.

If you no longer have that terminal, find the process listening on the app's port (normally `3000`):

```sh
lsof -nP -iTCP:3000 -sTCP:LISTEN
```

Use the `PID` from that output to inspect the process and its working directory. Replace `12345` below with the actual PID; confirm it belongs to this finance project before stopping it:

```sh
ps -p 12345 -o pid=,ppid=,command=
lsof -a -p 12345 -d cwd
# After confirming this is the finance server:
kill -TERM 12345
```

Run the first `lsof` command again to check that nothing is listening on that port. Substitute the port you launched on if it was different. Avoid stopping all Node processes, since other apps may use Node too.

### Resume

Run `./scripts/run.sh` (or `./scripts/run.sh production`) again from the project directory. Your saved accounts, balances, and FX history remain available. The server checks for the latest available FX quote on startup. Rates missed while stopped cannot be backfilled by the current free endpoint; charts use earlier quotes when available, or estimate dates before the first recorded quote using the latest API rate with an Estimated FX label.

### Remove permanently

If you want to keep your records, first download a JSON backup from **Settings → Download JSON backup** and save it **outside this project folder**. Then stop all app instances as described above and move your `finance` project folder to the Trash in Finder. This removes the app, its bundled runtime/dependencies, and its default database (`data/wealth.sqlite`); no service installed by the launcher needs uninstalling. A database configured elsewhere with `WEALTH_DB` and any exported backups remain in their chosen locations and must be removed separately if you also want to delete those records.

For GitHub setup, privacy exclusions, and push commands, see [GitHub setup and push commands in the technical report](TECHNICAL_REPORT.md#github-setup-and-push-commands).

## Transfer your data to another computer

The default database is **`data/wealth.sqlite` inside the project folder**. Its SQLite `-wal` and `-shm` files may be present beside it. `WEALTH_DB` selects a different location if you explicitly set it. Git clone/pull does not transfer your balances.

Recommended transfer:

1. On the original computer, run the app and choose **Settings → Download JSON backup**. Save `wealth-backup.json` outside the project. It contains all accounts, balance entries, notes, historical FX quotes, spending sheets, settings and reporting currency.
2. Transfer that file privately to your other computer, for example through AirDrop or an encrypted drive. Do not attach it to GitHub issues, commits or releases.
3. Clone the app repository on the other computer. Install the Node version described above, then run the commands below from the cloned folder. The project-local `.runtime/` is intentionally not cloned.

   ```sh
   git config core.hooksPath scripts/git-hooks
   npm ci
   ./scripts/run.sh
   ```

4. Open the local app, then **Settings → Restore a JSON backup**. Select the transferred file, review the counts and confirm replacement. Restore replaces the destination's records; export them first if they need to be kept.
5. Verify your account balances and history. Both computers now have independent local copies; subsequent changes do not synchronize through GitHub. A later transfer is another whole-dataset replacement, not a merge.

On a system without a POSIX shell, run `npm run dev` or `npm run build` followed by `npm start` instead of the shell launcher. Validate the app on that system; current browser/runtime checks were performed on this Mac.

For a physical SQLite copy instead, **stop every app process using that database on both computers first**. Copy the complete source database set (`wealth.sqlite` and any remaining `wealth.sqlite-wal` / `wealth.sqlite-shm`) privately, and replace the destination database set while stopped. Preserve the old destination files separately first; never mix old sidecars with a different main database. Do not copy only the `.sqlite` file while the app is running. JSON export/restore is the simpler portable option and avoids WAL consistency mistakes.

## Everyday use

- Reloading keeps the selected tab (Dashboard, Spending, Accounts, History or Settings) in the same browser tab. Unsaved edits still need **Save changes** before reloading.

- **Net worth history** shows the amount and percentage change from the first to the last plotted date for the selected range (for example, **6M change**). The dates identify the available history when it is shorter than the requested period. The vertical axis fits the selected period’s values with padding so small changes remain visible; labels and comparisons still show actual amounts. Your selected period is remembered when switching tabs or reloading in the same browser tab. Drag across the chart to compare a custom interval.

- **Spending**, the second tab, is a yearly January–December spreadsheet. Opening the tab scrolls the table to the current month (Seoul time), keeping category labels pinned. Type a year and press Enter (or leave the year field) to load it. Add detail rows under Housing, Utilities, Transportation, F&B, Family Support, or Misc; enter a detailed category. The old row-level note input is hidden; previously saved row notes remain in backups and exports. The same rows span every month, so adding a fourth Misc item leaves the other months blank on that row and keeps all subtotals and the final Total aligned. Drag the grip beside each detail to reorder it within its category (mouse or touch); its amounts and notes move together. Save changes persists the row order. Escape cancels a drag; the focused grip also supports the keyboard’s up/down keys.
- In a spending amount cell, type `50 + 60`, then press Enter or leave the cell to get `110`. Reopening shows the result; append `+ 20` to continue adding. Use the cell's **×** to clear its previous result. Addition uses exact decimal arithmetic; other operators and negative amounts are not accepted. Blank is different from an explicitly entered zero.
- Every spending cell, including blank cells and newly added rows, has a note icon. Click it to add or modify a note while editing, without saving first; green icons indicate notes. Close with **Done**, Escape, or a click outside, then use **Save changes** to persist the sheet. Clearing an amount keeps its note; **Clear note** removes only the note. Notes are included in JSON backups, monthly note columns in CSV, and cell comments in Excel.
- Spending shows each year’s **Last updated** date and time in Seoul time, recorded when you save. Unsaved edits keep the previous date. Older sheets show “Not recorded” until their next save; new years show “Not saved yet.” Spending sheets use **KRW**, with a fixed currency label instead of a selector. New years use KRW independently of the dashboard reporting currency. Spending does not change account balance snapshots or net worth. Use **Save changes**; unsaved changes are guarded when switching years/tabs or closing the browser. Save first, then choose **CSV** or **Excel** to download that year with details, notes, monthly subtotals and the final total. On smaller screens, scroll inside the sheet; category labels, month headers and totals remain pinned.
- **Dashboard** shows net worth, the chart, allocation, compact active-account balances, and the five most recently saved updates. Click a summary row to open account details; **View all accounts** and **View full history** lead to the management tabs. Recent updates show their effective dates but are ordered by save sequence, including edits and backdated entries.
- **Accounts** contains full account cards, search, Add account, and individual Update actions. Click anywhere on a card's main area to open details; Update stays separate. Click outside account details to close them, even after scrolling. Account and balance forms stay open on outside clicks.
- Choose your **Reporting currency** at the top (USD, VND, KRW, or another currency). This preference is saved and included in JSON backups. Totals, charts, and converted balances use it; accounts keep their original currency.
- Choose **Add account**, select a currency, and give it any name (Bank, Fund, Savings, or another name). Country and account category are no longer required. Overview totals and allocation group by currency or individual account.
- Choose **Update balance**, select an account, and enter its total current value. The form shows that account’s previous balance, currency and effective date above the amount field; switching accounts updates this reference. Accounts without history show “No previous balance recorded.” Comma-grouped pasted amounts work; zero is valid. USD supports cents; VND/KRW require whole units. A small conversion estimate and exchange ratio appear beneath the amount as you type, including the rate date and any stale/manual status. Typing uses cached rates and never calls the provider per keystroke. Other currencies use their standard fractional precision (for example, JPY has no decimals and KWD has three).
- Choose the effective date in Asia/Seoul and optionally add notes. Future dates are rejected.
- Open an account name to see its history, switch native/reporting-currency charts, edit metadata, archive/restore, or permanently remove it.
- **History** lets you edit/delete snapshots and export CSV. The most recently saved update for a date determines that day's closing balance; other updates remain in history.
- **Settings → Exchange rates** shows automatic-update status, the rate date, and a Refresh button. Manual rate-entry fields have been removed. If an older custom override is active, choose **Use automatic rates** to return to provider rates; historical rate records are retained.
- **Settings** exports a full JSON backup and previews a restore before asking for explicit replacement confirmation. A restore is transactional. Keep backups private.
- Hover over a chart to inspect a day. Press and drag to compare two dates; the readout shows the amount and percentage change, ordered from earlier to later even when dragging backwards. Selection remains until cleared. Keyboard: arrow keys inspect, Shift + arrows/Home/End select, Escape clears. Touch supports horizontal dragging while vertical gestures scroll.
- Long chart histories use fewer x-axis labels, spaced by month, quarter, half-year or year to fit the available width. Daily values remain available when hovering or comparing dates.
- Theme preferences are saved in the database.

## Persistence and architecture

The SQLite file is **`data/wealth.sqlite`**, with WAL enabled and foreign keys enforced. It stores spending years as well as accounts, balance snapshots, FX and settings. Restarting the browser, server, or computer preserves it. `WEALTH_DB` can select another database (used for isolated tests). Keep `data/` unless you intend to delete your saved records. Use JSON export for portable backups; copying a live SQLite file alone can omit its WAL.

Tables: `accounts`, `entries`, `rates`, `spending`, `settings`, and versioned `migrations`. Validated typed JSON payloads preserve decimal strings without SQLite float coercion; entry account/rate references are relational foreign keys. Migrations are applied once at startup. Migration 3 adds yearly spending storage; JSON backups now use version 3 and include spending cell notes. Version-2 backups still restore with existing spending and row notes preserved. Version-1 backups still restore, with no spending sheets; restoring one replaces any destination spending too. CSV/XLSX exports are reports, not full backups. Migration 2 preserves record order explicitly so incremental writes and backup restoration retain the same ordering. Writes and imports are atomic; unchanged rows are left untouched, and only new, edited, or removed records generate writes. The dataset design favors simple local use over large-scale concurrent access.

- Next.js App Router, React, TypeScript
- `better-sqlite3`: explicit SQL and a small versioned migration instead of an ORM, with fewer generated artifacts for a single-user local database
- `decimal.js`: exact decimal arithmetic for calculations; floats only at the visualization/formatting boundary
- Zod: server and backup validation
- Recharts and Lucide: interactive charts and icons
- Custom CSS and native dialog/form controls instead of Tailwind/shadcn: light-only styling with no component-generation setup or remote font dependency

## Financial semantics

The overview always shows today. Each chart date uses the latest account balance on or before that date, exactly once. Snapshots are not transactions and are never summed as deposits. A global persisted update sequence resolves same-day ties, including edits. Missing data differs from explicit zero. Incomplete totals are labeled partial; aggregate historical charts show known values as partial totals (labeled in the chart readout) and leave gaps when no account can be valued. Accounts without any history do not acquire invented balances. Archived accounts are excluded from **all** overview dates, with their records retained for detail views and backups; this is not an archival-date accounting model.

Totals use the latest saved rate on or before the selected day, or a manual override active on that day. Month-over-month comparisons use the same historical-rate/fallback policy as the chart, label an estimated baseline, and are shown only when both totals are complete. Balance changes may include deposits/withdrawals and are not investment returns. The chart connects computed daily observations with straight lines. Dragging snaps to calendar-day values, never to an interpolated intraday value.

The chart has one automatic daily valuation mode. Each calendar day carries forward the latest native account balance on or before that day and converts it using that day’s saved FX quote, or the fallback policy below when history is missing. A rate change therefore changes the chart even if no account balance was entered. Account detail charts use the same daily rates when switched out of native currency. Historical balance entries never create or imply income transactions.

If a daily quote was missed, the latest **earlier** quote is carried forward and labeled “Cached FX from [date]” in the chart readout. For past dates before any historical rate exists, the latest available API quote is applied as **Estimated FX**. Existing historical or carried-forward rates always take priority; future manual overrides and entry-linked recording-time rates are not used for this fallback. Unsupported currency pairs remain unavailable. The free endpoint has no historical backfill in this app, so days missed while the Mac/server is off cannot be reconstructed as real daily rates. Monthly comparisons include currency changes and remain balance changes, not investment returns.

A backdated balance can now draw a line from its effective date even if FX collection began later. Estimated days, inspected values, and drag comparisons are labeled. These estimated historical totals can change when the latest API rate changes; no fabricated historical quotes or daily totals are saved. A stale latest quote is identified by its actual date and outdated status. If no usable API quote exists at all, values remain missing; isolated valid days remain visible as points. Native account history never needs FX.

Manual overrides retain their active date range when disabled or replaced. Daily closing valuations use the override active at the end of that Seoul calendar day; clearing one during the day restores the API valuation for that day. Older inactive manual records without a recorded end are retained in backups but are not guessed into historical charts. The original entry FX references are retained for backup compatibility; they no longer drive charts.

USD, VND, and KRW were verified in the live [ExchangeRate-API open endpoint](https://open.er-api.com/v6/latest/USD). Server-side requests fetch USD-base quotes; VND→KRW is KRW-per-USD divided by VND-per-USD. Every valid provider quote is stored as KRW per native-currency unit; Cross-currency amounts use the source KRW quote divided by the target KRW quote, with decimal arithmetic. Same-currency conversion is always identity, even offline. Other currencies follow the same cross-rate calculation. The picker uses the runtime’s standard currency catalog; missing provider quotes remain visibly unavailable, and Settings provides rate status and refresh instead of manual quote inputs. Existing caches without the expanded quote map refresh on next access. Older FX snapshots and version-1 backups remain readable (a missing reporting preference defaults to KRW), and legacy country/category metadata is retained in JSON backups. The [provider](https://www.exchangerate-api.com/docs/free) updates daily and permits caching. Attribution is shown in the app.

The open-access endpoint is free and requires no API key, subscription, or billing setup; there is no paid fallback. The provider publishes **daily**, not live intraday, rates. API responses are cached in SQLite with the provider’s update and next-update timestamps. A server-side scheduler starts automatically with `npm run dev`, `npm start`, or the launcher. It checks the cache immediately and every five minutes, including when no browser is open. Opening/saving a balance and returning to the window also check the cache. The browser refreshes displayed values every five minutes and advances the overview date after midnight in Seoul. External fetching happens only when the next update is due, the cache is missing/incomplete, 24 hours have elapsed, or you request a manual refresh. Simultaneous requests share a refresh; attempts are limited to one per minute to avoid repeated requests during failures.

Failed fetches preserve the cache and display a warning in both the dashboard and the balance preview. Rates past the provider’s next-update time are marked outdated even if just fetched. Older snapshots without provider timestamps use a conservative age check. No rate is invented when either side of a conversion is missing. Native balances can always be saved. Manual overrides remain visibly labeled until disabled. Historical edits retain their original FX reference for audit/backup compatibility; the amount preview shows the latest selected rates. The scheduler runs only while the local Next.js server is running and the Mac is awake. It catches up to the latest available quote on restart, without fabricating missed daily quotes. Repeated fetches of the same provider update are deduplicated, while distinct daily updates remain in SQLite and JSON backups.

## Privacy

Launch scripts bind only to `127.0.0.1`; API routes reject nonlocal Host headers and mismatched Origin headers. Writes require JSON. No bank credentials, tracking scripts, remote fonts, or frontend API secrets. Next.js telemetry is disabled in launch/build scripts. SQLite and JSON backups are not encrypted; protect the Mac and backups appropriately. This app has no login and **must not be exposed through public hosting or a reverse proxy** without adding authentication and authorization.

## Checks

When using the included runtime:

```sh
export PATH="$PWD/.runtime/node/bin:$PATH"
npm test
npm run typecheck
npm run build
```

The unit suite covers precision, snapshots, carry-forward, future exclusion, same-day ordering, edits/deletions, zero/missing values, daily FX movements and missing-day handling, API errors, database reopen persistence, and transactional JSON restoration. Fixtures exist only in temporary test databases.

For the HTTP integration test, start an isolated server:

```sh
WEALTH_DB=/tmp/morrow-http-test.sqlite npm start -- --port 3197
# In another terminal:
python3 tests/http-check.py
```

It requires internet access to validate live FX and expects a fresh database with no balances. It tests the UI response, three currencies, edits, export/restore, validation, and cross-origin rejection. Never point test commands at your real financial database.

Browser checks (same isolated server):

```sh
PLAYWRIGHT_BROWSERS_PATH="$PWD/.runtime/browsers" npx playwright install chromium
PLAYWRIGHT_BROWSERS_PATH="$PWD/.runtime/browsers" node tests/browser-check.mjs
```

The browser suite exercises desktop/mobile layouts, balance saving and editing, reload persistence, light appearance with a dark system preference, and settings navigation. Screenshots are written to the ignored `.runtime/` folder.

The date-picker regression checks Chromium and WebKit (Safari's engine), including selecting July 11, 2026 after using the month/year dropdowns, touch, keyboard, save and reload. Run against a separate test database, never personal records:

```sh
PLAYWRIGHT_BROWSERS_PATH="$PWD/.runtime/browsers" npx playwright install chromium webkit
WEALTH_DB="$PWD/.runtime/date-picker-regression.sqlite" npm start -- --port 3198
# In another terminal, from the project directory with Node on PATH:
PLAYWRIGHT_BROWSERS_PATH="$PWD/.runtime/browsers" node tests/date-picker-check.mjs
```

Reporting-currency browser checks use a separate database and port:

```sh
WEALTH_DB="$PWD/.runtime/reporting-test.sqlite" npm start -- --port 3200
# In another terminal:
PLAYWRIGHT_BROWSERS_PATH="$PWD/.runtime/browsers" node tests/reporting-check.mjs
```

Daily FX verification uses fake-clock tests for scheduled collection and an isolated browser server:

```sh
WEALTH_DB="$PWD/.runtime/daily-chart-test.sqlite" npm start -- --port 3201
PLAYWRIGHT_BROWSERS_PATH="$PWD/.runtime/browsers" node tests/daily-chart-check.mjs
```

## Computation and storage

Daily converted balances and net-worth totals are **never persisted**. Only manually entered balance snapshots, spending sheets, account metadata/settings, and raw FX provider quotes are stored. Raw daily FX history is necessary input: the free latest-rate endpoint cannot reconstruct prior quotes, and recalculation cannot recover a missing historical rate. No existing financial or FX history is pruned.

Chart series are computed on demand for the visible range. FX lookup uses a binary search; unchanged balances/rates reuse the preceding calculation. The rendered series is memoized only in browser memory so dragging, hovering, or opening controls does not regenerate history. Drag comparisons read two exact decimal endpoint totals and do not call the API or write to SQLite. Floats are used only for drawing.

Drag comparisons use the displayed totals even when different accounts have balances at the two dates. Changes in account coverage, partial totals, and estimated FX are labeled; newly recorded accounts can contribute to the amount and percentage change. Only an endpoint with no total at all cannot be compared; missing totals are not treated as zero. A zero starting balance yields an amount change with an unavailable percentage. Missing values inside a selected range and cached FX are disclosed.

```sh
WEALTH_DB="$PWD/.runtime/chart-interaction-test.sqlite" npm start -- --port 3202
PLAYWRIGHT_BROWSERS_PATH="$PWD/.runtime/browsers" node tests/chart-interaction-check.mjs
```
