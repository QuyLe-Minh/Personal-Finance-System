# Finance — Personal dashboard

Keep track of your account balances, see how your net worth changes over time, and organize your monthly spending in one place. Finance runs on your computer and keeps your records locally.

You enter balances and spending yourself; there is no bank connection or automatic transaction import. Accounts can use different currencies, including USD, VND, and KRW, while the dashboard brings them together in your chosen reporting currency.

## Get started

Open Terminal in the `finance` folder and run:

```sh
./scripts/run.sh
```

Keep that terminal open, then visit [your dashboard](http://127.0.0.1:3000) in a browser. The first launch may take a little longer while the app finishes setup. If the launcher asks for Node.js, install version 22.13+ or 24 LTS and run it again.

To set up your dashboard:

1. Choose your **Reporting currency** at the top of the page.
2. Open **Accounts** and add an account with a name and currency. You can also rename the starter accounts, which begin without balances.
3. Choose **Update balance**, enter the account’s total value, select the date it applies to, and save. Add a note if useful.
4. Repeat for your other accounts, then open **Dashboard** to see your totals.

Enter the full account balance each time. For example, if savings grow from 1,000 to 1,200, record **1,200** as the new balance. Dates use Seoul time, and future dates are unavailable. Zero is accepted; negative balances are not supported.

## Find your way around

| Tab | What you can do |
| --- | --- |
| **Dashboard** | See your net worth, balance history, how your money is distributed, and recent updates. |
| **Spending** | Track monthly expenses in a yearly sheet and download CSV or Excel reports. |
| **Accounts** | Add and find accounts, update balances, and open account details. |
| **History** | Review, correct, or delete saved balance entries and export them to CSV. |
| **Settings** | Check exchange rates, download a full backup, or restore your records. |

## Keep balances up to date

Use **Update balance** whenever you want to record a new value. The form shows the account’s previous balance for reference, and you can paste amounts with commas. USD accepts cents; VND and KRW use whole amounts.

Open an account to review its history, rename it, or compare its balance in its original currency and your reporting currency. Changing the reporting currency changes the dashboard’s presentation while preserving the amounts you entered.

You can archive an account and restore it later. **Archived accounts are excluded from both current totals and past dashboard charts**, while their records remain available in account details and backups. Permanently removing an account deletes its balance history too.

## Track spending

Open **Spending** and select a year. New sheets use **KRW**, independently of your dashboard’s reporting currency.

1. Add detail rows under Housing, Utilities, Transportation, F&B, Family Support, or Misc.
2. Enter amounts in the appropriate months. You can type `50 + 60` and press Enter to get `110`.
3. Use a cell’s note icon for extra details. Green icons indicate saved or drafted notes; clearing an amount keeps its note.
4. Drag a row’s handle to reorder it within its category.
5. Choose **Save changes** to keep your edits. The **Last updated** time shows when that year was last saved, in Seoul time.

Monthly, category, and yearly totals update as you work. On smaller screens, scroll within the sheet to see other months. Save before switching away or closing the app, then choose **CSV** or **Excel** to download the year with its totals and notes.

Spending is tracked separately from your accounts: entering an expense does not deduct it from an account balance or change your net worth.

## Understand your charts and currencies

Choose a time range to see your balance history. Hover over a day to inspect it, or drag across the chart to compare two dates. You can also use arrow keys to inspect dates, Shift + arrow keys to compare, and Escape to clear a selection.

A recorded balance carries forward until your next entry. Changes can reflect money added or withdrawn, changes in account value, and exchange-rate movements, so the chart’s percentage change is not an investment return.

Exchange rates update automatically while the app is running and your computer is awake. Check their status or request a refresh in **Settings → Exchange rates**. Your account balances always require manual updates.

A few labels help explain incomplete history:

- **Partial totals** mean some balances or currency conversions are unavailable.
- **Cached FX** means an earlier saved exchange rate is being used.
- **Estimated FX** means a historical date uses the latest available rate because older rates are missing. These estimates can change when rates update.

Missed daily exchange rates cannot be recovered when you reopen the app. If an update fails, saved rates remain available, with an outdated-rate warning when applicable. You can still record balances in their original currency.

## Back up or move your records

Your saved records survive closing the browser or restarting your computer. By default, they live in the project’s `data` folder, so keep that folder to retain your records.

To make a full backup, choose **Settings → Download JSON backup** and save the file outside the project folder. It includes your accounts, balances, notes, spending sheets, exchange-rate history, and preferences. CSV and Excel downloads are reports; use the JSON backup to restore the app.

To move to another computer:

1. Download a JSON backup on the original computer.
2. Transfer it privately, for example with AirDrop or an encrypted drive.
3. Set up and open Finance on the other computer using the getting-started instructions above.
4. Choose **Settings → Restore a JSON backup**, select the file, and review the preview before confirming.

**Restoring replaces all records on the destination.** Back up anything you want to keep there first. The two computers keep independent copies; changes do not sync automatically, and downloading the app from GitHub does not transfer your records.

## Stop, resume, or remove Finance

To stop the app, press **Control-C** in the terminal where you started it. Your saved records stay in place. Closing only the browser tab leaves the app and exchange-rate updates running while your computer is awake.

To resume, run `./scripts/run.sh` again and reopen the dashboard. Finance does not start automatically after a restart.

To remove Finance, download a backup first if you want to keep your records, stop the app, and move the project folder to the Trash. This also removes records stored in its default location. Backups or records you chose to store elsewhere remain in those locations.

## Privacy

Finance is intended for use on your own computer and has no login screen. Your account names, balances, and spending are not sent to the exchange-rate service. Saved records and backups are not encrypted by the app, so keep them private and protect access to your computer. Do not expose the app publicly.

## Technical details

For installation alternatives, troubleshooting, architecture, calculation rules, testing, and maintenance, see [TECHNICAL_REPORT.md](TECHNICAL_REPORT.md).
